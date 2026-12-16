# UI operations are kept separate from process discovery so they can be tested
# with fake controls, without opening or changing a real browser.
function IsBrowserWindow($controls) {
  $ids = @($controls | ForEach-Object { $_.Current.AutomationId })
  if ($ids -contains 'SidebarToggleButton') { return $true }
  if ($ids -notcontains 'AppMenuButton') { return $false }
  return @($controls | Where-Object { $_.Current.ControlType -eq $ct::Document -and -not $_.Current.IsOffscreen }).Count -gt 0
}

function WaitForDiaCondition($condition, $message) {
  $timer = [Diagnostics.Stopwatch]::StartNew()
  do {
    if (& $condition) { return }
    Start-Sleep -Milliseconds 50
  } while ($timer.ElapsedMilliseconds -lt 1500)
  throw $message
}

function SidebarVisible($window, [bool]$fresh = $false) {
  if (-not $fresh) { Refresh $window }
  $containers = @($window.Controls | Where-Object { $_.Current.AutomationId -eq 'SpacesScrollViewer' -and -not $_.Current.IsOffscreen })
  if ($containers.Count -eq 1) { return $true }
  if ($containers.Count -gt 1) { throw 'Dia sidebar is ambiguous. Nothing was toggled.' }
  $toggle = ById $window 'SidebarToggleButton'
  $pattern = $null
  if ($toggle.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern, [ref]$pattern)) {
    if ($pattern.Current.ToggleState -eq [System.Windows.Automation.ToggleState]::Off) { return $false }
  }
  # Do not infer hidden state just from a missing container: startup, dialogs,
  # or an unsupported layout could otherwise cause us to hide a visible sidebar.
  # Dia 1.10 uses an invoke-only button with the same label in both states.
  # Confirm stable browser chrome and absence of both sidebar controls.
  if ($toggle.Current.Name -eq 'Toggle sidebar' -and $toggle.Current.IsEnabled -and -not $toggle.Current.IsOffscreen) {
    $ids = @($window.Controls | ForEach-Object { $_.Current.AutomationId })
    if ($ids -contains 'WindowDragRegion' -and $ids -contains 'BackButton' -and
        $ids -notcontains 'SpacesScrollViewer' -and $ids -notcontains 'SpaceSwitcherButton') { return $false }
  }
  if ($toggle.Current.Name -eq 'Show sidebar') { return $false }
  throw 'Cannot determine Dia sidebar visibility. Show the sidebar manually and retry.'
}

function SetSidebarVisible($window, [bool]$visible) {
  if ((SidebarVisible $window) -eq $visible) { return }
  $toggle = ById $window 'SidebarToggleButton'
  $pattern = $null
  if ($toggle.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern, [ref]$pattern)) {
    $pattern.Toggle()
  } else {
    InvokeControl $toggle
  }
  WaitForDiaCondition {
    try { return (SidebarVisible $window) -eq $visible } catch { return $false }
  } 'Dia did not change sidebar visibility. Show the sidebar manually and retry.'
}

function NeedsSidebar($request, $window) {
  if ($request.operation -in 'focused-tab','open-extension','switch-space','focus-tab','close-tab','read-tab') { return $true }
  # Named windows need the space list even if the app menu stays visible.
  if ($request.operation -eq 'new-window' -and $request.profile) { return $true }
  return ($request.operation -in 'new-tab','new-window','new-incognito-window' -and
    $window.Controls.Current.AutomationId -notcontains 'AppMenuButton')
}

function WithSidebar($window, $action) {
  $restoreHidden = -not (SidebarVisible $window $true)
  try {
    if ($restoreHidden) { SetSidebarVisible $window $true }
    & $action
  } finally {
    # Runs on action errors and reveal timeouts too. Do not touch windows that
    # closed when their last tab was closed.
    if ($restoreHidden -and (IsDiaWindowOpen $window)) {
      try { SetSidebarVisible $window $false } catch {
        throw 'The Dia action may have completed, but its hidden sidebar could not be restored. Hide it manually and refresh before retrying.'
      }
    }
  }
}

function ShowDiaSpace($window, $name, [bool]$fresh = $false) {
  if (-not $fresh) { Refresh $window }
  $target = @(Spaces $window | Where-Object { $_.Name -ceq $name })
  if ($target.Count -ne 1) { throw 'Space is missing or ambiguous. Refresh the spaces list.' }
  if ($target[0].Active) { return }
  InvokeControl $target[0].Button
  WaitForDiaCondition {
    try {
      Refresh $window
      return @(Spaces $window | Where-Object { $_.Name -ceq $name -and $_.Active }).Count -eq 1
    } catch { return $false }
  } 'Dia did not switch to the requested space.'
}

function SearchWindowSpaces($window) {
  $spaces = @(Spaces $window)
  $original = @($spaces | Where-Object Active)
  if ($original.Count -ne 1) { throw 'Cannot identify the current Dia space.' }
  $rows = New-Object 'System.Collections.Generic.List[object]'
  $visitedOther = $false
  try {
    foreach ($s in @($original[0]) + @($spaces | Where-Object { -not $_.Active })) {
      if (-not $s.Active) {
        $visitedOther = $true
        ShowDiaSpace $window $s.Name
      }
      foreach ($tab in @(Tabs $window)) {
        $row = PublicTab $tab
        $row.isActiveSpace = $s.Active
        if (-not $s.Active) { $row.isFocused = $false }
        $rows.Add($row)
      }
    }
  } finally {
    if ($visitedOther) {
      try { ShowDiaSpace $window $original[0].Name }
      catch { throw 'The original Dia space could not be restored. Switch back manually.' }
    }
  }
  return @{ spaces=$spaces; tabs=$rows.ToArray() }
}

function TabCloseButtons($element) {
  ChromeControls $element | Where-Object {
    $_.Current.ControlType -eq $ct::Button -and $_.Current.Name -eq 'Close tab' -and $_.Current.IsEnabled
  }
}

# Some Dia versions instantiate the close button only while hovering the row.
# Hover only. Never click by position, and don't undo a user's mouse movement.
function HoverForClose($element) {
  Add-Type -AssemblyName System.Windows.Forms
  $scroll = $null
  if ($element.TryGetCurrentPattern([System.Windows.Automation.ScrollItemPattern]::Pattern, [ref]$scroll)) {
    $scroll.ScrollIntoView()
  }
  $rect = $element.Current.BoundingRectangle
  if ($rect.IsEmpty -or $element.Current.IsOffscreen) { throw 'The tab is offscreen. Scroll it into view and retry.' }
  $original = [Windows.Forms.Cursor]::Position
  $point = New-Object Drawing.Point([int]($rect.X + $rect.Width / 2), [int]($rect.Y + $rect.Height / 2))
  try {
    [Windows.Forms.Cursor]::Position = $point
    WaitForDiaCondition { @(TabCloseButtons $element).Count -gt 0 } 'Dia did not expose a Close tab button.'
    $buttons = @(TabCloseButtons $element)
    if ($buttons.Count -ne 1) { throw 'Ambiguous Close tab button.' }
    $selection = $element.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern)
    if (-not $selection.Current.IsSelected) { throw 'TAB_NOT_FOUND: Selection changed.' }
    InvokeControl $buttons[0]
  } finally {
    if ([Windows.Forms.Cursor]::Position -eq $point) { [Windows.Forms.Cursor]::Position = $original }
  }
}

function CloseTabControl($window, $tabId) {
  Refresh $window
  $before = @(Tabs $window)
  $tabs = @($before | Where-Object { $_.tabId -ceq $tabId -and $_.isFocused })
  if ($tabs.Count -ne 1) { throw 'TAB_NOT_FOUND: Tab changed or closed. Refresh the tab list.' }
  # Scope the close button to this exact tab. Never send a customizable shortcut
  # or select a global Close button (which might belong to a panel/window).
  $buttons = @(TabCloseButtons $tabs[0].Element)
  if ($buttons.Count -eq 0 -and $tabs[0].Element -is [System.Windows.Automation.AutomationElement]) {
    HoverForClose $tabs[0].Element
  } elseif ($buttons.Count -eq 1) {
    InvokeControl $buttons[0]
  } else {
    throw 'The selected tab does not expose one Close tab button. No shortcut was sent.'
  }
  WaitForDiaCondition {
    if (-not (IsDiaWindowOpen $window)) { return $before.Count -eq 1 }
    Refresh $window
    $after = @(Tabs $window)
    if ($after.Count -ne $before.Count - 1) { return $false }
    $remaining = @($after | ForEach-Object { $_.tabId })
    foreach ($old in $before) {
      if ($old.tabId -ceq $tabId) { continue }
      if ($remaining -cnotcontains $old.tabId) { return $false }
    }
    return $remaining -cnotcontains $tabId
  } 'Could not verify which tab closed. Refresh and check the remaining tabs before retrying.'
}
