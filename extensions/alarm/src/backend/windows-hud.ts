import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export type HudDisplay = {
  timeText: string;
  titleText: string;
  badgeText: string;
  tags: string[];
  lines: string[];
};

export type HudBatchItem = {
  id: string;
  display: HudDisplay;
  line: string;
};

export function rebuildBatchDisplay(
  items: HudBatchItem[],
  active: Set<string>,
): HudDisplay | null {
  const remaining = items.filter((item) => active.has(item.id));
  const first = remaining[0]?.display;
  if (!first) return null;
  if (remaining.length === 1) return first;
  return {
    timeText: first.timeText,
    titleText: first.titleText,
    badgeText: `${remaining.length} ALARMS`,
    tags: first.tags,
    lines: remaining.slice(1).map((item) => item.line),
  };
}

function encodePowerShell(script: string): string {
  return Buffer.from(script, "utf16le").toString("base64");
}

const WINDOWS_HUD_PS_SCRIPT = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Xaml, System.Windows.Forms, System.Drawing
Add-Type -Namespace RaycastAlarm -Name Win32 -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("user32.dll")]
public static extern int GetWindowLong(System.IntPtr hWnd, int nIndex);
[System.Runtime.InteropServices.DllImport("user32.dll")]
public static extern int SetWindowLong(System.IntPtr hWnd, int nIndex, int dwNewLong);
'@

$payloadFile = $env:RAYCAST_ALARM_HUD_PAYLOAD_FILE
if ([string]::IsNullOrWhiteSpace($payloadFile) -or -not [System.IO.File]::Exists($payloadFile)) {
  [Console]::Out.Write('{"action":"error"}')
  exit 0
}
$rawPayload = [System.IO.File]::ReadAllText($payloadFile, [System.Text.Encoding]::UTF8)
if ([string]::IsNullOrWhiteSpace($rawPayload)) {
  [Console]::Out.Write('{"action":"error"}')
  exit 0
}
$payload = $rawPayload | ConvertFrom-Json
if ($null -eq $payload) {
  [Console]::Out.Write('{"action":"error"}')
  exit 0
}

$parentProc = $null
$parentPid = 0
if ($env:RAYCAST_ALARM_PARENT_PID -and [int]::TryParse($env:RAYCAST_ALARM_PARENT_PID, [ref]$parentPid) -and $parentPid -gt 1) {
  try { $parentProc = [System.Diagnostics.Process]::GetProcessById($parentPid) } catch { $parentProc = $null }
}

[xml]$xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        WindowStyle="None"
        AllowsTransparency="True"
        Background="Transparent"
        Topmost="True"
        ShowInTaskbar="False"
        ShowActivated="False"
        ResizeMode="NoResize"
        SizeToContent="Height"
        Width="384"
        FontFamily="Segoe UI, Microsoft YaHei UI">
  <Border Margin="12" CornerRadius="24" BorderBrush="#26FFFFFF" BorderThickness="1">
    <Border.Background>
      <LinearGradientBrush StartPoint="0,0" EndPoint="1,1">
        <GradientStop Color="#EB1B1E3B" Offset="0.0"/>
        <GradientStop Color="#F5111326" Offset="1.0"/>
      </LinearGradientBrush>
    </Border.Background>
    <Border.Effect>
      <DropShadowEffect BlurRadius="22" ShadowDepth="6" Opacity="0.52" Color="#000000"/>
    </Border.Effect>
    <Grid>
      <StackPanel Margin="22,22,22,26">
        <StackPanel Orientation="Horizontal" Margin="0,0,0,15">
          <Border x:Name="IconRing" Width="56" Height="56" CornerRadius="15" BorderBrush="#D9FF7A45" BorderThickness="1.5" Padding="3" VerticalAlignment="Center">
            <Border CornerRadius="12" ClipToBounds="True" Background="#1AFFFFFF">
              <Image x:Name="AppIcon" Width="47" Height="47" Stretch="UniformToFill"/>
            </Border>
          </Border>
          <StackPanel Margin="14,0,0,0" VerticalAlignment="Center">
            <TextBlock x:Name="BadgeText" Foreground="#FF7A45" FontSize="11" FontWeight="SemiBold"/>
            <TextBlock x:Name="TimeText" Foreground="#F6F1E7" FontSize="34" FontWeight="Bold" Margin="0,-3,0,0"/>
          </StackPanel>
        </StackPanel>

        <TextBlock x:Name="TitleText" Foreground="#FFFFFF" FontSize="17" FontWeight="SemiBold" TextWrapping="Wrap" MaxHeight="50" TextTrimming="CharacterEllipsis" Margin="0,0,0,6"/>
        <TextBlock x:Name="LinesText" Foreground="#B8F6F1E7" FontSize="13" TextWrapping="Wrap" MaxHeight="116" TextTrimming="CharacterEllipsis" Margin="0,0,0,8" Visibility="Collapsed"/>
        <WrapPanel x:Name="TagsPanel" Margin="0,0,0,10" Visibility="Collapsed"/>

        <Button x:Name="SnoozeBtn" Height="44" Margin="0,6,0,9" Cursor="Hand" Foreground="#FFFFFF" FontSize="14.5" FontWeight="Bold">
          <Button.Template>
            <ControlTemplate TargetType="Button">
              <Border x:Name="Bg" Background="#FF7A45" CornerRadius="22">
                <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
              </Border>
              <ControlTemplate.Triggers>
                <Trigger Property="IsMouseOver" Value="True">
                  <Setter TargetName="Bg" Property="Background" Value="#FF8B5E"/>
                </Trigger>
                <Trigger Property="IsPressed" Value="True">
                  <Setter TargetName="Bg" Property="Background" Value="#E86835"/>
                </Trigger>
              </ControlTemplate.Triggers>
            </ControlTemplate>
          </Button.Template>
        </Button>

        <Grid>
          <Grid.ColumnDefinitions>
            <ColumnDefinition Width="*"/>
            <ColumnDefinition Width="9"/>
            <ColumnDefinition Width="*"/>
          </Grid.ColumnDefinitions>
          <Button x:Name="Snooze2Btn" Grid.Column="0" Height="38" Cursor="Hand" Foreground="#FFFFFF" FontSize="13.5" FontWeight="SemiBold">
            <Button.Template>
              <ControlTemplate TargetType="Button">
                <Border x:Name="Bg" Background="#1DFFFFFF" CornerRadius="19">
                  <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
                </Border>
                <ControlTemplate.Triggers>
                  <Trigger Property="IsMouseOver" Value="True">
                    <Setter TargetName="Bg" Property="Background" Value="#2EFFFFFF"/>
                  </Trigger>
                  <Trigger Property="IsPressed" Value="True">
                    <Setter TargetName="Bg" Property="Background" Value="#3DFFFFFF"/>
                  </Trigger>
                </ControlTemplate.Triggers>
              </ControlTemplate>
            </Button.Template>
          </Button>
          <Button x:Name="DismissBtn" Grid.Column="2" Height="38" Cursor="Hand" Foreground="#FFFFFF" FontSize="13.5" FontWeight="SemiBold" Content="Dismiss">
            <Button.Template>
              <ControlTemplate TargetType="Button">
                <Border x:Name="Bg" Background="#1DFFFFFF" CornerRadius="19">
                  <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
                </Border>
                <ControlTemplate.Triggers>
                  <Trigger Property="IsMouseOver" Value="True">
                    <Setter TargetName="Bg" Property="Background" Value="#2EFFFFFF"/>
                  </Trigger>
                  <Trigger Property="IsPressed" Value="True">
                    <Setter TargetName="Bg" Property="Background" Value="#3DFFFFFF"/>
                  </Trigger>
                </ControlTemplate.Triggers>
              </ControlTemplate>
            </Button.Template>
          </Button>
        </Grid>
      </StackPanel>

      <Border Height="3" Margin="22,0,22,10" VerticalAlignment="Bottom" CornerRadius="1.5" Background="#16FFFFFF" ClipToBounds="True">
        <Border x:Name="ProgressFill" CornerRadius="1.5" Background="#D9FF7A45" RenderTransformOrigin="0,0.5">
          <Border.RenderTransform>
            <ScaleTransform x:Name="ProgressScale" ScaleX="1" ScaleY="1"/>
          </Border.RenderTransform>
        </Border>
      </Border>
    </Grid>
  </Border>
</Window>
'@

$reader = New-Object System.Xml.XmlNodeReader $xaml
$window = [Windows.Markup.XamlReader]::Load($reader)

$appIcon = $window.FindName('AppIcon')
$badgeBlock = $window.FindName('BadgeText')
$timeBlock = $window.FindName('TimeText')
$titleBlock = $window.FindName('TitleText')
$linesBlock = $window.FindName('LinesText')
$tagsPanel = $window.FindName('TagsPanel')
$snoozeBtn = $window.FindName('SnoozeBtn')
$snooze2Btn = $window.FindName('Snooze2Btn')
$dismissBtn = $window.FindName('DismissBtn')
$progressFill = $window.FindName('ProgressFill')

if ($payload.iconPath) {
  try {
    $fullIcon = [System.IO.Path]::GetFullPath([string]$payload.iconPath)
    if ([System.IO.File]::Exists($fullIcon)) {
      $bmp = New-Object System.Windows.Media.Imaging.BitmapImage
      $bmp.BeginInit()
      $bmp.CacheOption = [System.Windows.Media.Imaging.BitmapCacheOption]::OnLoad
      $bmp.UriSource = New-Object System.Uri($fullIcon)
      $bmp.EndInit()
      $bmp.Freeze()
      $appIcon.Source = $bmp
    }
  } catch {}
}

$snoozeMin = [int]$payload.snoozeMinutes
$snooze2Min = [int]$payload.secondSnoozeMinutes
$snoozeBtn.Content = "Snooze $snoozeMin min"
$snooze2Btn.Content = "+$snooze2Min min"

$tagBg = (New-Object System.Windows.Media.BrushConverter).ConvertFromString('#18FFFFFF')
$tagFg = (New-Object System.Windows.Media.BrushConverter).ConvertFromString('#CCF6F1E7')

$applyDisplay = {
  param($d)
  $badgeBlock.Text = [string]$d.badgeText
  $timeBlock.Text = [string]$d.timeText
  $titleBlock.Text = [string]$d.titleText

  $lineArr = @()
  if ($null -ne $d.lines) { $lineArr = @($d.lines | ForEach-Object { [string]$_ } | Where-Object { $_ -ne '' }) }
  if ($lineArr.Count -gt 5) {
    $extra = $lineArr.Count - 5
    $lineArr = @($lineArr[0..4]) + @("+$extra more")
  }
  if ($lineArr.Count -gt 0) {
    $linesBlock.Text = ($lineArr -join [Environment]::NewLine)
    $linesBlock.Visibility = 'Visible'
  } else {
    $linesBlock.Text = ''
    $linesBlock.Visibility = 'Collapsed'
  }

  $tagsPanel.Children.Clear()
  $tagArr = @()
  if ($null -ne $d.tags) { $tagArr = @($d.tags | Select-Object -First 4) }
  if ($tagArr.Count -gt 0) {
    foreach ($t in $tagArr) {
      $chip = New-Object System.Windows.Controls.Border
      $chip.CornerRadius = New-Object System.Windows.CornerRadius(10)
      $chip.Background = $tagBg
      $chip.Padding = New-Object System.Windows.Thickness(9, 3, 9, 3)
      $chip.Margin = New-Object System.Windows.Thickness(0, 0, 6, 4)
      $tb = New-Object System.Windows.Controls.TextBlock
      $tb.Text = [string]$t
      $tb.FontSize = 11.5
      $tb.MaxWidth = 150
      $tb.TextTrimming = [System.Windows.TextTrimming]::CharacterEllipsis
      $tb.Foreground = $tagFg
      $chip.Child = $tb
      [void]$tagsPanel.Children.Add($chip)
    }
    $tagsPanel.Visibility = 'Visible'
  } else {
    $tagsPanel.Visibility = 'Collapsed'
  }
}

& $applyDisplay $payload
$script:currentSignature = ($payload | Select-Object timeText, titleText, badgeText, tags, lines | ConvertTo-Json -Compress)

$script:workLeft = [System.Windows.SystemParameters]::WorkArea.Left
$script:workTop = [System.Windows.SystemParameters]::WorkArea.Top
$script:workWidth = [System.Windows.SystemParameters]::WorkArea.Width
$script:workHeight = [System.Windows.SystemParameters]::WorkArea.Height

$reposition = {
  $window.MaxHeight = [Math]::Max(300, $script:workHeight - 32)
  $window.Left = $script:workLeft + ($script:workWidth - $window.Width) / 2
  $preferredTop = [Math]::Max($script:workTop + 20, $script:workTop + $script:workHeight * 0.10)
  $actualH = if ($window.ActualHeight -gt 0) { $window.ActualHeight } else { 320 }
  $maxTop = ($script:workTop + $script:workHeight) - $actualH - 16
  $window.Top = [Math]::Max($script:workTop + 12, [Math]::Min($preferredTop, $maxTop))
}
& $reposition

$window.Add_SourceInitialized({
  $hwnd = (New-Object System.Windows.Interop.WindowInteropHelper($window)).Handle
  $exStyle = [RaycastAlarm.Win32]::GetWindowLong($hwnd, -20)
  # WS_EX_NOACTIVATE (0x08000000) | WS_EX_TOOLWINDOW (0x00000080)
  [void][RaycastAlarm.Win32]::SetWindowLong($hwnd, -20, ($exStyle -bor 0x08000080))
  try {
    $screen = [System.Windows.Forms.Screen]::FromPoint([System.Windows.Forms.Cursor]::Position)
    $wa = $screen.WorkingArea
    $src = [System.Windows.PresentationSource]::FromVisual($window)
    if ($null -ne $src -and $null -ne $src.CompositionTarget) {
      $m = $src.CompositionTarget.TransformFromDevice
      $tl = $m.Transform((New-Object System.Windows.Point($wa.Left, $wa.Top)))
      $br = $m.Transform((New-Object System.Windows.Point($wa.Right, $wa.Bottom)))
      $script:workLeft = $tl.X
      $script:workTop = $tl.Y
      $script:workWidth = $br.X - $tl.X
      $script:workHeight = $br.Y - $tl.Y
      & $reposition
    }
  } catch {}
})
$window.Add_SizeChanged({ & $reposition })

$script:player = $null
$script:replayTimer = $null
$targetVol = [double]$payload.targetVolume
$ramp = @(0.75, 0.9, 1.0)
$script:round = if ([int]$payload.autoSnoozeCount -gt 0) { 2 } else { 0 }

if ($targetVol -gt 0 -and $payload.soundPath) {
  try {
    $fullSound = [System.IO.Path]::GetFullPath([string]$payload.soundPath)
    if ([System.IO.File]::Exists($fullSound)) {
      $script:player = New-Object System.Windows.Media.MediaPlayer
      $script:player.Add_MediaFailed({
        if ($null -ne $script:replayTimer) { $script:replayTimer.Stop() }
      })
      $script:player.Open((New-Object System.Uri($fullSound)))
      $playRound = {
        try {
          if ($null -eq $script:player) { return }
          $script:player.Position = [TimeSpan]::Zero
          $script:player.Volume = [Math]::Min(1.0, [Math]::Max(0.0, $targetVol * $ramp[$script:round]))
          $script:player.Play()
          if ($script:round -lt 2) { $script:round++ }
        } catch {
          if ($null -ne $script:replayTimer) { $script:replayTimer.Stop() }
        }
      }
      $script:replayTimer = New-Object System.Windows.Threading.DispatcherTimer
      $script:replayTimer.Interval = [TimeSpan]::FromMilliseconds(250)
      $script:replayTimer.Add_Tick({
        $script:replayTimer.Stop()
        & $playRound
      })
      $script:player.Add_MediaEnded({
        if ($null -ne $script:replayTimer) { $script:replayTimer.Start() }
      })
      & $playRound
    }
  } catch {}
}

$script:done = $false
$script:outputJson = '{"action":"timeout"}'
$pollTimer = New-Object System.Windows.Threading.DispatcherTimer
$timeoutTimer = New-Object System.Windows.Threading.DispatcherTimer

$finish = {
  param([string]$json)
  if ($script:done) { return }
  $script:done = $true
  $script:outputJson = $json
  $pollTimer.Stop()
  $timeoutTimer.Stop()
  if ($null -ne $script:replayTimer) { $script:replayTimer.Stop() }
  if ($null -ne $script:player) {
    try { $script:player.Stop(); $script:player.Close() } catch {}
    $script:player = $null
  }
  try { $window.Close() } catch {}
}

$window.Add_Closed({
  if (-not $script:done) { & $finish '{"action":"timeout"}' }
})

$snoozeBtn.Add_Click({ & $finish ("{""action"":""snooze"",""minutes"":$snoozeMin}") })
$snooze2Btn.Add_Click({ & $finish ("{""action"":""snooze"",""minutes"":$snooze2Min}") })
$dismissBtn.Add_Click({ & $finish '{"action":"dismiss"}' })

$timeoutSec = [Math]::Max(0.1, [double]$payload.timeoutSeconds)
$timeoutTimer.Interval = [TimeSpan]::FromSeconds($timeoutSec)
$timeoutTimer.Add_Tick({ & $finish '{"action":"timeout"}' })

$pollTimer.Interval = [TimeSpan]::FromMilliseconds(350)
$pollTimer.Add_Tick({
  if ($script:done) { return }
  if ($null -ne $parentProc) {
    try {
      if ($parentProc.HasExited) {
        & $finish '{"action":"external"}'
        return
      }
    } catch {}
  }
  $statePath = [string]$payload.stateFilePath
  if (-not $statePath -or -not [System.IO.File]::Exists($statePath)) { return }
  try {
    $rawState = $null
    $fs = New-Object System.IO.FileStream(
      $statePath,
      [System.IO.FileMode]::Open,
      [System.IO.FileAccess]::Read,
      ([System.IO.FileShare]::ReadWrite -bor [System.IO.FileShare]::Delete)
    )
    try {
      $sr = New-Object System.IO.StreamReader($fs, [System.Text.Encoding]::UTF8)
      $rawState = $sr.ReadToEnd()
      $sr.Dispose()
    } finally {
      $fs.Dispose()
    }
    if ([string]::IsNullOrWhiteSpace($rawState)) { return }
    $state = $rawState | ConvertFrom-Json
    if ($null -eq $state -or $null -eq $state.alarms) { return }

    $activeIds = New-Object 'System.Collections.Generic.HashSet[string]'
    foreach ($a in @($state.alarms)) {
      if ($null -ne $a -and [string]$a.status -eq 'ringing' -and [string]$a.ringingSessionId -eq [string]$payload.sessionId) {
        [void]$activeIds.Add([string]$a.id)
      }
    }
    if ($activeIds.Count -eq 0) {
      & $finish '{"action":"external"}'
      return
    }
    if ($null -ne $payload.items) {
      $rem = @($payload.items | Where-Object { $activeIds.Contains([string]$_.id) })
      if ($rem.Count -eq 0) {
        & $finish '{"action":"external"}'
        return
      }
      $first = $rem[0].display
      $nextDisplay = if ($rem.Count -eq 1) {
        $first
      } else {
        [PSCustomObject]@{
          timeText  = $first.timeText
          titleText = $first.titleText
          badgeText = "$($rem.Count) ALARMS"
          tags      = $first.tags
          lines     = @($rem | Select-Object -Skip 1 | ForEach-Object { [string]$_.line })
        }
      }
      $sig = ($nextDisplay | Select-Object timeText, titleText, badgeText, tags, lines | ConvertTo-Json -Compress)
      if ($sig -ne $script:currentSignature) {
        $script:currentSignature = $sig
        & $applyDisplay $nextDisplay
      }
    }
  } catch {}
})

$window.Add_Loaded({
  try {
    $anim = New-Object System.Windows.Media.Animation.DoubleAnimation(1.0, 0.0, (New-Object System.Windows.Duration([TimeSpan]::FromSeconds($timeoutSec))))
    $progressFill.RenderTransform.BeginAnimation([System.Windows.Media.ScaleTransform]::ScaleXProperty, $anim)
  } catch {}
  $pollTimer.Start()
  $timeoutTimer.Start()
})

[void]$window.ShowDialog()
[Console]::Out.Write($script:outputJson)
`;

export function showWindowsAlarmHUD(payloadJson: string): Promise<string> {
  const payloadFile = join(tmpdir(), `raycast-alarm-hud-${randomUUID()}.json`);
  writeFileSync(payloadFile, payloadJson, { encoding: "utf8", mode: 0o600 });

  return new Promise<string>((resolve, reject) => {
    const child = spawn(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-STA", "-Command", "-"],
      {
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
        env: {
          ...process.env,
          RAYCAST_ALARM_HUD_PAYLOAD_FILE: payloadFile,
          RAYCAST_ALARM_PARENT_PID: String(process.pid),
        },
      },
    );
    const killChild = () => {
      try {
        child.kill();
      } catch {
        // Ignore cleanup errors on process exit.
      }
    };
    process.once("exit", killChild);
    child.stdin?.end(WINDOWS_HUD_PS_SCRIPT, "utf8");
    const stdout: string[] = [];
    const stderr: string[] = [];
    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => stdout.push(chunk));
    child.stderr?.on("data", (chunk: string) => stderr.push(chunk));
    child.once("error", (err) => {
      process.removeListener("exit", killChild);
      reject(err);
    });
    child.once("exit", (code) => {
      process.removeListener("exit", killChild);
      const out = stdout.join("").trim();
      if (code === 0 && out) {
        resolve(out);
        return;
      }
      reject(
        new Error(
          stderr.join("").trim() ||
            out ||
            `Windows Alarm HUD exited with code ${code ?? "unknown"}`,
        ),
      );
    });
  }).finally(() => {
    try {
      rmSync(payloadFile, { force: true });
    } catch {
      // Ignore temp file cleanup errors.
    }
  });
}

const WINDOWS_PREVIEW_PS_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName PresentationCore, WindowsBase
$rawPath = $env:RAYCAST_ALARM_SOUND_PATH
$vol = [double]$env:RAYCAST_ALARM_SOUND_VOLUME
if ($rawPath) {
  $path = [System.IO.Path]::GetFullPath($rawPath)
  if ([System.IO.File]::Exists($path)) {
    $frame = New-Object System.Windows.Threading.DispatcherFrame
    $player = New-Object System.Windows.Media.MediaPlayer
    $stop = { $frame.Continue = $false }
    $player.Add_MediaEnded($stop)
    $player.Add_MediaFailed($stop)
    $timer = New-Object System.Windows.Threading.DispatcherTimer
    $timer.Interval = [TimeSpan]::FromSeconds(4)
    $timer.Add_Tick({ $timer.Stop(); $frame.Continue = $false })
    $player.Open((New-Object System.Uri($path)))
    $player.Volume = [Math]::Min(1.0, [Math]::Max(0.0, $vol))
    $timer.Start()
    $player.Play()
    [System.Windows.Threading.Dispatcher]::PushFrame($frame)
    $timer.Stop()
    $player.Stop()
    $player.Close()
  }
}
`;

export function spawnWindowsSoundPreview(
  soundPath: string,
  volume: number,
): ChildProcess {
  return spawn(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-STA",
      "-EncodedCommand",
      encodePowerShell(WINDOWS_PREVIEW_PS_SCRIPT),
    ],
    {
      windowsHide: true,
      stdio: "ignore",
      env: {
        ...process.env,
        RAYCAST_ALARM_SOUND_PATH: soundPath,
        RAYCAST_ALARM_SOUND_VOLUME: String(volume),
      },
    },
  );
}

const WINDOWS_TOAST_PS_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$clean = {
  param([string]$s)
  if ($null -eq $s) { return '' }
  return [System.Text.RegularExpressions.Regex]::Replace($s, '[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F]', '')
}
$title = & $clean ([string]$env:RAYCAST_ALARM_NOTIFY_TITLE)
$body  = & $clean ([string]$env:RAYCAST_ALARM_NOTIFY_TEXT)
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml("<toast><visual><binding template='ToastGeneric'><text/><text/></binding></visual></toast>")
$nodes = $xml.GetElementsByTagName('text')
[void]$nodes.Item(0).AppendChild($xml.CreateTextNode($title))
[void]$nodes.Item(1).AppendChild($xml.CreateTextNode($body))
$appId = (Get-StartApps | Where-Object { $_.AppID -like 'Raycast*' } | Select-Object -First 1 -ExpandProperty AppID)
if (-not $appId) { $appId = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe' }
$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show($toast)
`;

export function notifyWindows(text: string, title = "Alarm") {
  const child = spawn(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-EncodedCommand",
      encodePowerShell(WINDOWS_TOAST_PS_SCRIPT),
    ],
    {
      windowsHide: true,
      stdio: "ignore",
      env: {
        ...process.env,
        RAYCAST_ALARM_NOTIFY_TITLE: title,
        RAYCAST_ALARM_NOTIFY_TEXT: text,
      },
    },
  );
  child.on("error", () => undefined);
}
