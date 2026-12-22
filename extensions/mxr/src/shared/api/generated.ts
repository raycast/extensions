export type paths = Record<string, never>;
export type webhooks = Record<string, never>;
export interface components {
  schemas: {
    AccountSummaryData: {
      account_id: components["schemas"]["AccountId"];
      capabilities?: components["schemas"]["AccountCapabilitiesData"];
      editable: components["schemas"]["AccountEditModeData"];
      email: string;
      enabled: boolean;
      identity?: components["schemas"]["AccountIdentityData"] | null;
      is_default: boolean;
      key?: string | null;
      name: string;
      provider_kind: string;
      send?: components["schemas"]["AccountSendConfigData"] | null;
      send_kind?: string | null;
      source: components["schemas"]["AccountSourceData"];
      sync?: components["schemas"]["AccountSyncConfigData"] | null;
      sync_kind?: string | null;
    };
    OneTimeCodeData: {
      account_id: components["schemas"]["AccountId"];
      code: string;
      current: boolean;
      expires_at: string;
      message_id: components["schemas"]["MessageId"];
      received_at: string;
      sender_email: string;
      sender_host: string;
      sender_name: string;
      subject: string;
      thread_id: components["schemas"]["ThreadId"];
    };
    Address: {
      email: string;
      name?: string | null;
    };
    MessageRowView: {
      account_id: string;
      attachment_filename?: string | null;
      attachment_id?: string | null;
      attachment_size_bytes?: number | null;
      bcc?: components["schemas"]["Address"][];
      cc?: components["schemas"]["Address"][];
      date: string;
      date_full: string;
      date_label: string;
      date_relative: string;
      has_attachments: boolean;
      id: string;
      kind: string;
      labels?: components["schemas"]["MessageLabelView"][];
      message_count?: number | null;
      message_ids?: string[] | null;
      open_commitment_count?: number | null;
      participants?: components["schemas"]["Address"][] | null;
      provider_id: string;
      sender: string;
      sender_detail?: string | null;
      snippet: string;
      starred: boolean;
      starred_message_ids?: string[] | null;
      subject: string;
      thread_id: string;
      to?: components["schemas"]["Address"][];
      triage_line?: string | null;
      triage_reason?: string | null;
      triage_verdict?: string | null;
      unread: boolean;
    };
    MessageBody: {
      attachments: components["schemas"]["AttachmentMeta"][];
      fetched_at: string;
      message_id: components["schemas"]["MessageId"];
      metadata?: components["schemas"]["MessageMetadata"];
      text_html?: string | null;
      text_plain?: string | null;
    };
    MessageLabelView: {
      color?: string | null;
      id: string;
      kind: string;
      name: string;
    };
    ThreadResponse: {
      bodies: components["schemas"]["MessageBody"][];
      body_failures: components["schemas"]["BodyFailure"][];
      earlier_before?: string | null;
      has_earlier: boolean;
      has_later: boolean;
      later_after?: string | null;
      messages: components["schemas"]["MessageRowView"][];
      reader_mode: string;
      right_rail: components["schemas"]["ThreadContextView"];
      summary?: components["schemas"]["ThreadSummaryData"] | null;
      thread: components["schemas"]["Thread"];
      total_messages: number;
    };
    SearchPage: {
      degraded?: components["schemas"]["DegradedSearchView"] | null;
      explain?: components["schemas"]["SearchExplain"] | null;
      groups: components["schemas"]["MessageGroupView"][];
      has_more: boolean;
      llm_calls?: number | null;
      mode: components["schemas"]["SearchMode"];
      next_offset?: number | null;
      prompt_version?: string | null;
      scope: string;
      sort: string;
      total: number;
    };
    MailboxResponse: {
      mailbox: components["schemas"]["MailboxPage"];
      shell: unknown;
      sidebar: unknown;
    };
    SyncAccountResult: {
      account_id: components["schemas"]["AccountId"];
      account_name: string;
      error?: string | null;
      result: components["schemas"]["SyncAccountResultKind"];
    };
    TodoResolutionBody: {
      action: components["schemas"]["TodoResolutionActionData"];
      dry_run?: boolean;
      suggestion_id: string;
    };
    ResponseData:
      | components["schemas"]["BridgeReplySyncStatus"]
      | components["schemas"]["BridgeReplyDraftSuggestion"]
      | {
          accounts: components["schemas"]["AccountSummaryData"][];
          kind: "Accounts";
        }
      | components["schemas"]["BridgeReplyTodoRunway"]
      | components["schemas"]["BridgeReplyTodoChange"]
      | components["schemas"]["BridgeReplyNow"]
      | components["schemas"]["BridgeReplyOneTimeCodes"]
      | components["schemas"]["BridgeReplyUpdatesDigest"]
      | components["schemas"]["BridgeReplyUpdatesLetGo"]
      | components["schemas"]["BridgeReplyRecordLedger"]
      | components["schemas"]["BridgeReplyModeDone"]
      | components["schemas"]["BridgeReplyMessages"]
      | components["schemas"]["BridgeReplyReadingEdition"]
      | components["schemas"]["BridgeReplyReadingLater"];
    NowData: {
      breakthrough_total?: number;
      breakthroughs?: components["schemas"]["NowBreakthroughData"][];
      coming_up?: components["schemas"]["RecordMomentData"][];
      due_soon: components["schemas"]["NowDueData"];
      empty_state?: string | null;
      first_run: components["schemas"]["TodoFirstRunData"];
      generated_at: string;
      header: string;
      headline: string;
      item_count: number;
      next_at?: string | null;
      not_now?: string | null;
      people: components["schemas"]["NowPeopleData"];
      reading?: components["schemas"]["NowReadingPickData"] | null;
      unaccounted?: components["schemas"]["UnaccountedInboxData"] | null;
      updates?: components["schemas"]["NowUpdatesCardData"] | null;
    };
    MessagesData: {
      empty_state?: string | null;
      filter?: components["schemas"]["MessagesFilterData"];
      generated_at: string;
      header: string;
      lapsed?: components["schemas"]["MessagesLapsedData"][];
      matched?: number;
      merge_suggestion_count: number;
      pinned: components["schemas"]["MessagesRowData"][];
      quiet: components["schemas"]["MessagesRowData"][];
      quiet_total: number;
      recent: components["schemas"]["MessagesRowData"][];
      recent_total: number;
      row_count: number;
      thread_count: number;
      your_turn: components["schemas"]["MessagesRowData"][];
      your_turn_split?: components["schemas"]["PeopleSplitData"];
    };
    MessagesRowData: {
      account_id: components["schemas"]["AccountId"];
      band: components["schemas"]["MessagesBandData"];
      closeness: components["schemas"]["ClosenessData"];
      draft?: components["schemas"]["MessagesRowDraftData"] | null;
      id: string;
      kind: components["schemas"]["MessagesRowKindData"];
      last_at: string;
      members?: components["schemas"]["PersonRefData"][];
      overdue: boolean;
      pace_label?: string | null;
      person?: components["schemas"]["PersonRefData"] | null;
      pinned: boolean;
      preview?: components["schemas"]["MessagesPreviewData"] | null;
      title: string;
      topics: components["schemas"]["MessagesTopicData"][];
      turn_since?: string | null;
      unread: boolean;
      usual_reply_seconds?: number | null;
      why: string;
      your_turn: boolean;
    };
    TodoRunwayData: {
      catchup_count: number;
      coming_up: components["schemas"]["TodoWeekData"][];
      done_this_week: components["schemas"]["TodoData"][];
      empty_state?: string | null;
      expired_since_last_looked: number;
      first_run: components["schemas"]["TodoFirstRunData"];
      generated_at: string;
      header: string;
      headline: string;
      later: components["schemas"]["TodoData"][];
      might_need_you?: components["schemas"]["TodoUncertainData"][];
      next_surface?: components["schemas"]["TodoNextData"] | null;
      now: components["schemas"]["TodoData"][];
      whenever: components["schemas"]["TodoData"][];
    };
    TodoData: {
      account_id: components["schemas"]["AccountId"];
      act_by_at?: string | null;
      action?: components["schemas"]["TodoActionData"] | null;
      amount?: components["schemas"]["TodoAmountData"] | null;
      catchup?: string | null;
      counterparty?: string | null;
      created_at: string;
      dismissed_at?: string | null;
      done_at?: string | null;
      due_at?: string | null;
      due_words?: string | null;
      expired_at?: string | null;
      fields: components["schemas"]["TodoFieldData"][];
      id: string;
      kind: string;
      looks_done?: components["schemas"]["TodoLooksDoneData"] | null;
      next?: string | null;
      origin: string;
      overdue: boolean;
      person_label?: string | null;
      relevant_until?: string | null;
      resolution?: components["schemas"]["TodoResolutionData"] | null;
      runway?: number | null;
      scheduled_for?: string | null;
      seen_revision?: string | null;
      source_date?: string | null;
      source_filed_at?: string | null;
      source_message_id?: components["schemas"]["MessageId"] | null;
      state: components["schemas"]["TodoStateData"];
      surface_at?: string | null;
      surfaced_at?: string | null;
      thread_id?: components["schemas"]["ThreadId"] | null;
      title: string;
      unread?: boolean | null;
      updated_at: string;
      user_touched: boolean;
      verb: string;
      when_label: string;
      why: string;
    };
    UpdatesDigestData: {
      changed: components["schemas"]["UpdateLineData"][];
      cut: components["schemas"]["UpdatesCutData"];
      empty_state?: string | null;
      expired?: components["schemas"]["UpdateExpiredData"][];
      expired_count: number;
      expired_line?: string | null;
      generated_at: string;
      header: string;
      headline: string;
      hidden_line?: string | null;
      let_go_line?: string | null;
      message_count: number;
      muted_total: number;
      needs_a_look: components["schemas"]["UpdateLineData"][];
      routine: components["schemas"]["UpdateLineData"][];
      selection_token: string;
      since: components["schemas"]["UpdatesSinceData"];
      source_count: number;
      source_total: number;
    };
    UpdateLineData: {
      account_id: components["schemas"]["AccountId"];
      auto_todo?: components["schemas"]["AutoTodoData"] | null;
      code?: string | null;
      count: number;
      delta?: components["schemas"]["UpdateDeltaData"] | null;
      fact: string;
      fact_message_id?: components["schemas"]["MessageId"] | null;
      fact_source: string;
      id: string;
      in_todo?: string | null;
      latest_at: string;
      latest_message_id?: components["schemas"]["MessageId"] | null;
      latest_message_pinned?: boolean;
      latest_thread_id?: components["schemas"]["ThreadId"] | null;
      link?: components["schemas"]["UpdateLinkData"] | null;
      message_ids?: components["schemas"]["MessageId"][];
      numbers?: components["schemas"]["UpdateNumberData"][];
      provenance?: components["schemas"]["UpdateProvenanceData"][];
      section: components["schemas"]["UpdateSectionData"];
      seen_revision?: string | null;
      sender_email?: string;
      setting: components["schemas"]["UpdateSourceSettingData"];
      signal: components["schemas"]["UpdateSignalData"];
      source_filed_at?: string | null;
      source_key: string;
      source_name: string;
      suggestion?: string | null;
      thread_ids?: components["schemas"]["ThreadId"][];
      time_label?: string | null;
      todo_id?: string | null;
      todo_suggestion?: string | null;
      todo_title: string;
      tracker?: components["schemas"]["UpdateTrackerData"] | null;
      unread?: boolean | null;
      why: string;
    };
    ReadingEditionData: {
      bands: components["schemas"]["ReadingBandGroupData"][];
      empty?: components["schemas"]["ReadingEmptyData"] | null;
      expired_now: number;
      generated_at: string;
      header: string;
      last_visit_at?: string | null;
      later: components["schemas"]["ReadingItemData"][];
      later_count: number;
      left_off_here: boolean;
      pace_measured: boolean;
      pace_wpm: number;
      sources: components["schemas"]["ReadingSourceData"][];
    };
    ReadingItemData: {
      account_id: components["schemas"]["AccountId"];
      arrived_at: string;
      article_cached: boolean;
      domain?: string | null;
      engagement?: string | null;
      expires_at?: string | null;
      fades?: string | null;
      finished: boolean;
      item_key: string;
      kind: components["schemas"]["ReadingItemKindData"];
      later_at?: string | null;
      lead?: boolean;
      links?: components["schemas"]["ReadingLinkData"][];
      message_id: components["schemas"]["MessageId"];
      minutes: number;
      on_later: boolean;
      opened: boolean;
      progress: number;
      sender_email: string;
      shape: components["schemas"]["ReadingShapeData"];
      source: string;
      source_filed_at?: string | null;
      standfirst?: string | null;
      still_want_it?: boolean;
      thread_id: components["schemas"]["ThreadId"];
      title: string;
      tracked?: boolean;
      unsubscribe_offer?: string | null;
      url?: string | null;
      why: string;
      words: number;
    };
    RecordLedgerData: {
      coming_up: components["schemas"]["RecordMomentData"][];
      empty_state?: string | null;
      facets: components["schemas"]["RecordFacetsData"];
      filter: components["schemas"]["RecordFilterData"];
      first_run?: components["schemas"]["RecordFirstRunData"] | null;
      header: string;
      issuer?: components["schemas"]["RecordIssuerData"] | null;
      matching: number;
      months: components["schemas"]["RecordMonthData"][];
      records: components["schemas"]["RecordData"][];
      total: number;
    };
    RecordData: {
      account_id: components["schemas"]["AccountId"];
      amount?: components["schemas"]["RecordAmountData"] | null;
      checked: boolean;
      date?: string | null;
      delivered_at?: string | null;
      detail_line?: string | null;
      dismissed?: boolean;
      document_count: number;
      documents?: components["schemas"]["RecordDocumentData"][];
      fields?: components["schemas"]["RecordFieldData"][];
      group?: components["schemas"]["RecordGroupData"] | null;
      id: string;
      issuer?: string | null;
      issuer_records?: number | null;
      kind: components["schemas"]["RecordKindData"];
      kind_label: string;
      message_id?: components["schemas"]["MessageId"] | null;
      origin: string;
      pdf?: components["schemas"]["RecordDocumentData"] | null;
      place?: string | null;
      reference?: string | null;
      reference_label: string;
      return_by?: string | null;
      source_count: number;
      sources?: components["schemas"]["RecordSourceData"][];
      span_end?: string | null;
      span_start?: string | null;
      stage_line?: string | null;
      thread_id?: components["schemas"]["ThreadId"] | null;
      title?: string | null;
      unchecked_fields?: string[];
      valid_until?: string | null;
      warranty_until?: string | null;
      why: string;
    };
    DeskRowData: {
      account_id: components["schemas"]["AccountId"];
      age_seconds: number;
      back_at?: string | null;
      commitment_id?: string | null;
      counterparty_email: string;
      counterparty_name?: string | null;
      lane: components["schemas"]["DeskLaneKind"];
      message_id: components["schemas"]["MessageId"];
      message_ids: components["schemas"]["MessageId"][];
      overdue?: boolean;
      reason: string;
      since: string;
      starred?: boolean;
      subject: string;
      thread_id: components["schemas"]["ThreadId"];
      unread?: boolean;
      usual_samples?: number;
      usual_seconds?: number | null;
    };
    ModeKindData: "messages" | "todo" | "updates" | "reading" | "archive";
    ComposeSessionData: {
      accountId?: string | null;
      bodyMarkdown: string;
      cursorLine?: number | null;
      draftId?: string | null;
      draftIntent?: components["schemas"]["DraftIntent"] | null;
      draftPath: string;
      editorCommand?: string | null;
      frontmatter: components["schemas"]["ComposeFrontmatter"];
      issues: components["schemas"]["ComposeIssueView"][];
      kind?: string | null;
      preservedRecoveryPath?: string | null;
      previewHtml: string;
      rawContent: string;
      recoverySourcePath?: string | null;
      revision?: number | null;
      workspace?: components["schemas"]["ArchiveWorkspaceData"] | null;
    };
    ComposeAssistBody: {
      action?: components["schemas"]["AssistActionData"] | null;
      adjust?: components["schemas"]["AssistAdjustData"];
      draft: components["schemas"]["DraftTargetData"];
      instruction?: string | null;
      model?: string | null;
      revise?: string | null;
      selection?: components["schemas"]["TextRangeData"] | null;
      text: string;
    };
    ModelChoiceData: {
      available: boolean;
      cloud: boolean;
      id: string;
      label: string;
      sees?: string;
      unavailable_reason?: string | null;
    };
    AssistantModelsData: {
      choices: components["schemas"]["ModelChoiceData"][];
      current?: string | null;
    };
    ComposeProposalData: {
      action: components["schemas"]["AssistActionData"];
      base: string;
      changes: components["schemas"]["TextChangeData"][];
      composer_version: string;
      gaps: components["schemas"]["GapData"][];
      proposal_id: string;
      provenance: components["schemas"]["DraftProvenanceData"];
      style_marks?: components["schemas"]["ComposeStyleMarkData"][];
      style_score?: number;
      style_version?: string;
      text: string;
      yours_changed: number[];
    };
    AssistActionData: "write" | "finish" | "polish" | "edit_selection";
    DraftSafetyReport: {
      allowed: boolean;
      checked_at?: string | null;
      issues: components["schemas"]["DraftSafetyIssue"][];
      verdict?: components["schemas"]["DraftSafetyVerdict"];
    };
    ArchiveWorkspaceData: {
      recovery_generation: string;
      workspace_id: string;
    };
    ComposeAssistResponse: {
      proposal: components["schemas"]["ComposeProposalData"];
    };
    DraftTargetData:
      | {
          draft_id: components["schemas"]["DraftId"];
          kind: "stored";
        }
      | {
          all: boolean;
          kind: "reply";
          message_id: components["schemas"]["MessageId"];
        }
      | {
          kind: "forward";
          message_id: components["schemas"]["MessageId"];
          to: components["schemas"]["Address"][];
        }
      | {
          account_id: components["schemas"]["AccountId"];
          kind: "new";
          subject: string;
          to: components["schemas"]["Address"][];
        };
    AssistAdjustData: {
      more_formal?: boolean;
      proofread?: boolean;
      shorter?: boolean;
      warmer?: boolean;
    };
    TextChangeData: {
      kind: components["schemas"]["TextChangeKindData"];
      text: string;
    };
    GapData: {
      end: number;
      label: string;
      start: number;
    };
    AccountId: string;
    AccountCapabilitiesData: {
      batch_operations: boolean;
      delta_sync: boolean;
      labels: boolean;
      native_thread_ids: boolean;
      push: boolean;
      server_search: boolean;
      supports_local_drafts: boolean;
      supports_send: boolean;
      supports_server_drafts: boolean;
    };
    AccountEditModeData: "full" | "runtime_only";
    AccountIdentityData: {
      color: components["schemas"]["AccountColor"];
      tag: string;
    };
    AccountSendConfigData:
      | {
          type: "gmail";
        }
      | {
          type: "jmap";
        }
      | {
          client_id?: string | null;
          token_ref: string;
          type: "outlook_personal";
        }
      | {
          client_id?: string | null;
          token_ref: string;
          type: "outlook_work";
        }
      | {
          auth_required?: boolean;
          host: string;
          password?: string | null;
          password_ref: string;
          port: number;
          tls_cert_sha256?: string | null;
          tls_mode?: string | null;
          type: "smtp";
          use_tls: boolean;
          username: string;
        }
      | {
          type: "fake";
        };
    AccountSourceData: "runtime" | "config" | "both";
    AccountSyncConfigData:
      | {
          client_id: string;
          client_secret?: string | null;
          credential_source?: components["schemas"]["GmailCredentialSourceData"];
          token_ref: string;
          type: "gmail";
        }
      | {
          auth_required?: boolean;
          host: string;
          max_connections?: number;
          password?: string | null;
          password_ref: string;
          port: number;
          tls_cert_sha256?: string | null;
          tls_mode?: string | null;
          type: "imap";
          use_tls: boolean;
          username: string;
        }
      | {
          client_id?: string | null;
          token_ref: string;
          type: "outlook_personal";
        }
      | {
          client_id?: string | null;
          token_ref: string;
          type: "outlook_work";
        }
      | {
          auth_required?: boolean;
          bearer_token?: string | null;
          bearer_token_ref?: string | null;
          password?: string | null;
          password_ref?: string;
          session_url: string;
          type: "jmap";
          username: string;
        }
      | {
          auth_required?: boolean;
          host: string;
          leave_on_server?: boolean;
          password?: string | null;
          password_ref: string;
          port: number;
          tls_cert_sha256?: string | null;
          tls_mode?: string | null;
          type: "pop3";
          use_tls?: boolean;
          username: string;
        }
      | {
          type: "fake";
        };
    MessageId: string;
    ThreadId: string;
    AttachmentMeta: {
      content_id?: string | null;
      content_location?: string | null;
      disposition?: components["schemas"]["AttachmentDisposition"];
      filename: string;
      id: components["schemas"]["AttachmentId"];
      local_path?: string | null;
      message_id: components["schemas"]["MessageId"];
      mime_type: string;
      provider_id: string;
      size_bytes: number;
    };
    MessageMetadata: {
      auth_results?: string[];
      calendar?: components["schemas"]["CalendarMetadata"] | null;
      content_language?: string[];
      list_id?: string | null;
      raw_headers?: string | null;
      reply_to?: components["schemas"]["Address"][];
      text_html_source?: components["schemas"]["BodyPartSource"] | null;
      text_plain_format?: components["schemas"]["TextPlainFormat"] | null;
      text_plain_source?: components["schemas"]["BodyPartSource"] | null;
    };
    BodyFailure: {
      error: string;
      message_id: components["schemas"]["MessageId"];
    };
    ThreadContextView: {
      items: string[];
      title: string;
    };
    ThreadSummaryData: {
      generated_at: string;
      model: string;
      text: string;
    };
    Thread: {
      account_id: components["schemas"]["AccountId"];
      id: components["schemas"]["ThreadId"];
      latest_date: string;
      message_count: number;
      message_ids?: components["schemas"]["MessageId"][];
      participants: components["schemas"]["Address"][];
      snippet: string;
      subject: string;
      unread_count: number;
    };
    DegradedSearchView: {
      notice: string;
      reason: components["schemas"]["SearchDegradedReason"];
      searched_fields: string[];
    };
    SearchExplain: {
      dense_candidates: number;
      dense_window?: number | null;
      executed_mode: components["schemas"]["SearchMode"];
      final_results: number;
      lexical_candidates: number;
      lexical_window: number;
      notes: string[];
      requested_mode: components["schemas"]["SearchMode"];
      results: components["schemas"]["SearchExplainResult"][];
      rrf_k?: number | null;
      semantic_query?: string | null;
    };
    MessageGroupView: {
      id: string;
      label: string;
      rows: components["schemas"]["MessageRowView"][];
    };
    SearchMode: "lexical" | "hybrid" | "semantic";
    MailboxPage: {
      counts: components["schemas"]["MailboxCounts"];
      degraded?: components["schemas"]["DegradedSearchView"] | null;
      groups: components["schemas"]["MessageGroupView"][];
      has_more: boolean;
      lensLabel: string;
      next_offset?: number | null;
      view: components["schemas"]["MailboxView"];
    };
    SyncAccountResultKind: "started" | "joined" | "failed";
    TodoResolutionActionData: "preview" | "accept" | "dismiss" | "undo";
    BridgeReplySyncStatus: {
      kind: "SyncStatus";
      sync: components["schemas"]["AccountSyncStatus"];
    };
    BridgeReplyDraftSuggestion: {
      body: string;
      context_note?: string | null;
      humanizer?: components["schemas"]["HumanizerReportSummaryData"] | null;
      inferred_length?: components["schemas"]["DraftLengthHintData"] | null;
      inferred_register?: components["schemas"]["VoiceRegisterData"] | null;
      kind: "DraftSuggestion";
      model: string;
      provenance?: components["schemas"]["DraftProvenanceData"] | null;
      rewrite_iterations?: number;
      voice_match?: components["schemas"]["VoiceMatchData"] | null;
    };
    BridgeReplyTodoRunway: {
      kind: "TodoRunway";
      runway: components["schemas"]["TodoRunwayData"];
    };
    BridgeReplyTodoChange: {
      change: components["schemas"]["TodoChangeData"];
      kind: "TodoChange";
    };
    BridgeReplyNow: {
      kind: "Now";
      now: components["schemas"]["NowData"];
    };
    BridgeReplyOneTimeCodes: {
      codes: components["schemas"]["OneTimeCodeData"][];
      kind: "OneTimeCodes";
    };
    BridgeReplyUpdatesDigest: {
      digest: components["schemas"]["UpdatesDigestData"];
      kind: "UpdatesDigest";
    };
    BridgeReplyUpdatesLetGo: {
      kind: "UpdatesLetGo";
      result: components["schemas"]["UpdatesLetGoData"];
    };
    BridgeReplyRecordLedger: {
      kind: "RecordLedger";
      ledger: components["schemas"]["RecordLedgerData"];
    };
    BridgeReplyModeDone: {
      dry_run: boolean;
      items: components["schemas"]["ModeDoneOutcomeData"][];
      kind: "ModeDone";
      mutation_id?: string | null;
      undo_unavailable?: boolean;
    };
    BridgeReplyMessages: {
      kind: "Messages";
      messages: components["schemas"]["MessagesData"];
    };
    BridgeReplyReadingEdition: {
      edition: components["schemas"]["ReadingEditionData"];
      kind: "ReadingEdition";
    };
    BridgeReplyReadingLater: {
      copy: string;
      dry_run: boolean;
      items: components["schemas"]["ReadingLaterOutcomeData"][];
      kind: "ReadingLater";
      later_count: number;
    };
    NowBreakthroughData: {
      account_id: components["schemas"]["AccountId"];
      date: string;
      home: string;
      level: string;
      message_id: components["schemas"]["MessageId"];
      model?: string | null;
      sender_email: string;
      sender_name?: string | null;
      source: string;
      subject: string;
      thread_id: components["schemas"]["ThreadId"];
      unread?: boolean;
      why: string;
    };
    RecordMomentData: {
      at: string;
      group_id?: string | null;
      kind: string;
      label: string;
      record_id: string;
    };
    NowDueData: {
      more_line?: string | null;
      todos: components["schemas"]["NowTodoData"][];
      total: number;
    };
    TodoFirstRunData: {
      complete: boolean;
      reached?: string | null;
      scanned: number;
    };
    NowPeopleData: {
      more_line?: string | null;
      overload_line?: string | null;
      rows: components["schemas"]["NowPersonData"][];
      split?: components["schemas"]["PeopleSplitData"];
      total: number;
    };
    NowReadingPickData: {
      account_id: components["schemas"]["AccountId"];
      date: string;
      message_id: components["schemas"]["MessageId"];
      sender_email: string;
      sender_name?: string | null;
      subject: string;
      thread_id: components["schemas"]["ThreadId"];
      why: string;
    };
    UnaccountedInboxData: {
      inbox_unread_total: number;
      sample_senders?: string[];
      sample_subjects?: string[];
      unread_count: number;
    };
    NowUpdatesCardData: {
      cut_label?: string;
      early: boolean;
      headline?: string;
      let_go_line?: string | null;
      line: string;
      lines?: components["schemas"]["UpdateLineData"][];
      message_count: number;
      more_line?: string | null;
      selection_token?: string;
      since: string;
      source_count: number;
      thread_ids: components["schemas"]["ThreadId"][];
      title?: string;
      top_sources: components["schemas"]["NowUpdateSourceData"][];
    };
    MessagesFilterData: {
      past_pace?: boolean;
      turn?: components["schemas"]["MessagesTurnData"] | null;
      unread?: boolean;
    };
    MessagesLapsedData: {
      account_id: components["schemas"]["AccountId"];
      line: string;
      person: components["schemas"]["PersonRefData"];
    };
    PeopleSplitData: {
      others: number;
      write_with: number;
    };
    MessagesBandData: "your_turn" | "pinned" | "recent" | "quiet";
    ClosenessData: "close" | "regular" | "occasional" | "new";
    MessagesRowDraftData: {
      draft_id: components["schemas"]["DraftId"];
      reply_all: boolean;
      text: string;
      thread_id: components["schemas"]["ThreadId"];
      updated_at: string;
    };
    MessagesRowKindData: "person" | "group";
    PersonRefData: {
      addresses: string[];
      id: string;
      name?: string | null;
    };
    MessagesPreviewData: {
      kind: components["schemas"]["MessagesPreviewKindData"];
      message_id?: components["schemas"]["MessageId"] | null;
      model?: string | null;
      text: string;
    };
    MessagesTopicData: {
      account_id: components["schemas"]["AccountId"];
      last_at: string;
      message_count: number;
      message_ids: components["schemas"]["MessageId"][];
      reply_to_message_id: components["schemas"]["MessageId"];
      shape: components["schemas"]["ThreadShapeData"];
      state: components["schemas"]["TopicStateData"];
      subject: string;
      thread_id: components["schemas"]["ThreadId"];
      with?: string[];
    };
    TodoWeekData: {
      label: string;
      todos: components["schemas"]["TodoData"][];
      week_start: string;
    };
    TodoUncertainData: {
      asks: components["schemas"]["AskSummary"];
      subject: string;
      thread_id: components["schemas"]["ThreadId"];
    };
    TodoNextData: {
      at: string;
      label: string;
      title: string;
      todo_id: string;
    };
    TodoActionData: {
      domain?: string | null;
      kind?: components["schemas"]["TodoActionKindData"];
      label: string;
      message_id?: components["schemas"]["MessageId"] | null;
      trusted: boolean;
      url: string;
    };
    TodoAmountData: {
      currency: string;
      display: string;
      minor: number;
    };
    TodoFieldData: {
      checked: boolean;
      evidence?: string | null;
      field: string;
      source: string;
      source_label: string;
    };
    TodoLooksDoneData: {
      message_id?: components["schemas"]["MessageId"] | null;
      reason: string;
    };
    TodoResolutionData: {
      action: string;
      id: string;
      message_id: components["schemas"]["MessageId"];
      proposed_due_at?: string | null;
      proposed_due_words?: string | null;
      quote: string;
      quote_location: string;
      source_date: string;
      source_method: string;
      status: string;
      thread_id: components["schemas"]["ThreadId"];
    };
    TodoStateData: "open" | "done" | "dismissed" | "expired";
    UpdatesCutData: {
      at: string;
      cuts: string[];
      label: string;
      next_at: string;
      next_label: string;
      previous_at: string;
      title: string;
    };
    UpdateExpiredData: {
      account_id: components["schemas"]["AccountId"];
      expired_at: string;
      fact: string;
      kind: string;
      message_id: components["schemas"]["MessageId"];
      source_name: string;
      thread_id: components["schemas"]["ThreadId"];
    };
    UpdatesSinceData: {
      label: string;
      lines: components["schemas"]["UpdateLineData"][];
      message_count: number;
      source_count: number;
    };
    AutoTodoData: {
      reason_code: string;
      reason_text: string;
      state: string;
    };
    UpdateDeltaData: {
      against: string;
      change: number;
      previous_raw: string;
      raw: string;
      text: string;
    };
    UpdateLinkData: {
      domain: string;
      url: string;
    };
    UpdateNumberData: {
      raw: string;
      unit: string;
      value: number;
    };
    UpdateProvenanceData: {
      evidence: string;
      field: string;
      source: string;
    };
    UpdateSectionData: "needs_a_look" | "changed" | "routine";
    UpdateSourceSettingData: "every_digest" | "changes_only" | "muted" | "breakthrough";
    UpdateSignalData: "routine" | "changed" | "new_source" | "anomaly" | "needs_you";
    UpdateTrackerData: {
      delivery_id?: string | null;
      detail?: string | null;
      items?: components["schemas"]["DeliveryItemData"][];
      kind: string;
      order_number?: string | null;
      outcome: string;
      state: string;
      state_label: string;
      step?: number | null;
      steps?: string[];
      tracking_number?: string | null;
    };
    ReadingBandGroupData: {
      band: components["schemas"]["ReadingBandData"];
      items: components["schemas"]["ReadingItemData"][];
      label: string;
      note?: string | null;
    };
    ReadingEmptyData: {
      line: string;
      never_had_any: boolean;
    };
    ReadingSourceData: {
      account_id: components["schemas"]["AccountId"];
      affinity: number;
      evidence: string;
      finished: number;
      issues: number;
      median_gap_days?: number | null;
      name: string;
      new_source: boolean;
      opened: number;
      original_layout: boolean;
      sender_email: string;
      suggest_unsubscribe: boolean;
      unsubscribe: components["schemas"]["ReadingUnsubscribeData"];
      window_days: number;
    };
    ReadingItemKindData: "issue" | "link";
    ReadingLinkData: {
      article_cached: boolean;
      blurb?: string | null;
      domain: string;
      item_key: string;
      on_later: boolean;
      title: string;
      tracked: boolean;
      url: string;
    };
    ReadingShapeData: "single" | "digest" | "teaser" | "notice";
    RecordFacetsData: {
      checked: number;
      has_pdf: number;
      issuers: components["schemas"]["RecordFacetCountData"][];
      kinds: components["schemas"]["RecordFacetCountData"][];
      unchecked: number;
      years: components["schemas"]["RecordFacetCountData"][];
    };
    RecordFilterData: {
      checked?: boolean | null;
      group_id?: string | null;
      has_pdf?: boolean | null;
      issuer?: string | null;
      kinds?: components["schemas"]["RecordKindData"][];
      max_amount_minor?: number | null;
      min_amount_minor?: number | null;
      year?: number | null;
    };
    RecordFirstRunData: {
      complete: boolean;
      line: string;
      reached?: string | null;
      scanned: number;
    };
    RecordIssuerData: {
      count: number;
      first?: string | null;
      last?: string | null;
      name: string;
      totals: components["schemas"]["RecordAmountData"][];
    };
    RecordMonthData: {
      count: number;
      label: string;
      month: string;
      totals: components["schemas"]["RecordAmountData"][];
    };
    RecordAmountData: {
      currency: string;
      display: string;
      minor: number;
    };
    RecordDocumentData: {
      attachment_id: string;
      filename: string;
      is_pdf: boolean;
      message_id: components["schemas"]["MessageId"];
      mime_type: string;
      on_disk: boolean;
      size_bytes: number;
    };
    RecordFieldData: {
      checked: boolean;
      copy: string;
      evidence?: string | null;
      field: string;
      label: string;
      message_id?: components["schemas"]["MessageId"] | null;
      source: string;
      source_label: string;
      value: string;
    };
    RecordGroupData: {
      count: number;
      id: string;
      kind: string;
      span_end?: string | null;
      span_start?: string | null;
      title: string;
    };
    RecordKindData:
      "receipt" | "order" | "booking" | "invoice" | "statement" | "ticket" | "contract" | "warranty" | "account";
    RecordSourceData: {
      date: string;
      filed_by: string;
      message_id: components["schemas"]["MessageId"];
      stage: string;
      subject: string;
      thread_id?: components["schemas"]["ThreadId"] | null;
    };
    DeskLaneKind: "owed" | "due" | "waiting" | "people_new";
    DraftIntent: "new" | "reply" | "reply_all" | "forward";
    ComposeFrontmatter: {
      attach?: string[];
      bcc?: string;
      cc?: string;
      forward_source?: components["schemas"]["ForwardSource"] | null;
      from: string;
      "in-reply-to"?: string | null;
      intent?: components["schemas"]["DraftIntent"];
      references?: string[];
      signature?: string | null;
      subject: string;
      "thread-id"?: string | null;
      to: string;
    };
    ComposeIssueView: {
      message: string;
      severity: string;
    };
    TextRangeData: {
      end: number;
      start: number;
    };
    DraftProvenanceData: {
      conversation?: components["schemas"]["DraftSourceData"][];
      history_used: boolean;
      locality: components["schemas"]["AiLocalityData"];
      model: string;
      rewrite?: components["schemas"]["DraftRewriteProvenanceData"] | null;
      voice_examples?: components["schemas"]["DraftSourceData"][];
    };
    ComposeStyleMarkData: {
      context: string;
      end: number;
      name: string;
      pattern: number;
      start: number;
    };
    DraftSafetyIssue: {
      citations?: components["schemas"]["CitationRef"][];
      code: components["schemas"]["DraftSafetyIssueCode"];
      detail?: string | null;
      message: string;
      override_token?: string | null;
      severity: components["schemas"]["DraftSafetySeverity"];
    };
    DraftSafetyVerdict: "safe" | "warn" | "blocked";
    DraftId: string;
    TextChangeKindData: "kept" | "added" | "removed";
    AccountColor: "sky" | "amber" | "green" | "yellow" | "blue" | "vermilion" | "purple" | "slate" | "unknown";
    GmailCredentialSourceData: "bundled" | "custom";
    AttachmentDisposition: "attachment" | "inline" | "unspecified";
    AttachmentId: string;
    CalendarMetadata: {
      attendees?: components["schemas"]["CalendarAttendee"][];
      component_kind?: string | null;
      description?: string | null;
      dtstamp?: string | null;
      ends_at?: string | null;
      is_update?: boolean;
      location?: string | null;
      method?: string | null;
      organizer?: components["schemas"]["CalendarPerson"] | null;
      raw_ics?: string | null;
      recurrence_id?: string | null;
      rrule?: string | null;
      rsvp_requested?: boolean;
      sequence?: number | null;
      starts_at?: string | null;
      status?: string | null;
      summary?: string | null;
      uid?: string | null;
      viewer_attendee_email?: string | null;
      viewer_partstat?: components["schemas"]["CalendarPartstat"] | null;
      warnings?: string[];
    };
    BodyPartSource: "exact" | "derived_from_plain" | "derived_from_html" | "best_effort_summary";
    TextPlainFormat:
      | "Fixed"
      | {
          Flowed: {
            delsp: boolean;
          };
        };
    SearchDegradedReason: "index_stopped" | "index_rebuilding";
    SearchExplainResult: {
      dense_rank?: number | null;
      dense_score?: number | null;
      final_score: number;
      lexical_rank?: number | null;
      lexical_score?: number | null;
      message_id: components["schemas"]["MessageId"];
      rank: number;
    };
    MailboxCounts: {
      total: number;
      unread: number;
    };
    MailboxView: "threads" | "messages";
    AccountSyncStatus: {
      account_id: components["schemas"]["AccountId"];
      account_name: string;
      backoff_until?: string | null;
      consecutive_failures: number;
      current_cursor_summary?: string | null;
      failure_class?: string | null;
      healthy: boolean;
      last_attempt_at?: string | null;
      last_error?: string | null;
      last_success_at?: string | null;
      last_synced_count: number;
      progress?: components["schemas"]["SyncProgressData"] | null;
      sync_in_progress: boolean;
    };
    HumanizerReportSummaryData: {
      hits: components["schemas"]["HumanizerHitData"][];
      score: number;
    };
    DraftLengthHintData: "short" | "medium" | "long";
    VoiceRegisterData: "casual" | "neutral" | "formal";
    VoiceMatchData: {
      confidence: components["schemas"]["VoiceMatchConfidenceData"];
      notable_deltas: string[];
      score: number;
    };
    TodoChangeData: {
      action: string;
      changed: components["schemas"]["TodoData"][];
      correction_undo?: string | null;
      dry_run: boolean;
      summary: string;
      unchanged?: string[];
    };
    UpdatesLetGoData: {
      cut_at: string;
      dry_run: boolean;
      hidden_count: number;
      in_todo_count: number;
      items: components["schemas"]["ModeDoneOutcomeData"][];
      line: string;
      message_count: number;
      message_ids: components["schemas"]["MessageId"][];
      mutation_id?: string | null;
      selection_token: string;
      source_count: number;
      thread_ids: components["schemas"]["ThreadId"][];
      undo_unavailable?: boolean;
    };
    ModeDoneOutcomeData: {
      account_id?: components["schemas"]["AccountId"] | null;
      archived?: number;
      copy: string;
      error?: string | null;
      marked?: boolean;
      marked_read?: number;
      mode: components["schemas"]["ModeKindData"];
      provider: string;
      still_in?: components["schemas"]["ModeKindData"][];
      thread_id: components["schemas"]["ThreadId"];
      todos_ticked?: string[];
    };
    ReadingLaterOutcomeData: {
      changed: boolean;
      error?: string | null;
      item_key: string;
      on_later: boolean;
      title?: string | null;
    };
    NowTodoData: {
      todo: components["schemas"]["TodoData"];
      why: string;
    };
    NowPersonData: {
      new_sender?: components["schemas"]["ScreenerQuestionData"] | null;
      row: components["schemas"]["DeskRowData"];
      why: string;
    };
    NowUpdateSourceData: {
      count: number;
      sender_email: string;
      sender_name?: string | null;
    };
    MessagesTurnData: "all" | "mine" | "theirs";
    MessagesPreviewKindData: "ask" | "latest" | "you";
    ThreadShapeData: "one_to_one" | "group" | "copied";
    TopicStateData: "your_turn" | "waiting" | "quiet" | "done";
    AskSummary: {
      input_fingerprint: string;
      message_id: components["schemas"]["MessageId"];
      more_units: boolean;
      pending_body: boolean;
      policy_version: string;
      units: components["schemas"]["AskUnitSummary"][];
    };
    TodoActionKindData: "open_email";
    DeliveryItemData: {
      name: string;
      quantity?: number | null;
    };
    ReadingBandData: "since_last_visit" | "earlier" | "fading";
    ReadingUnsubscribeData: "one_click" | "link" | "mailto" | "none";
    RecordFacetCountData: {
      count: number;
      label: string;
      value: string;
    };
    ForwardSource: {
      account_id: components["schemas"]["AccountId"];
      attachments: components["schemas"]["DraftAttachment"][];
      content: components["schemas"]["DraftContentSchema"];
      draft_id: components["schemas"]["DraftId"];
      message_id: components["schemas"]["MessageId"];
    };
    DraftSourceData: {
      date: string;
      from_me: boolean;
      message_id: components["schemas"]["MessageId"];
      person: string;
      person_name?: string | null;
      thread_id: components["schemas"]["ThreadId"];
    };
    AiLocalityData: "local" | "cloud";
    DraftRewriteProvenanceData: {
      history_used: boolean;
      locality: components["schemas"]["AiLocalityData"];
      model: string;
      outcome?: components["schemas"]["DraftRewriteOutcomeData"];
      rejected_by?: string | null;
    };
    CitationRef: {
      field?: string;
      message_id?: string | null;
      quote?: string;
      thread_id?: string | null;
    };
    DraftSafetyIssueCode:
      | "no_recipients"
      | "invalid_recipient"
      | "missing_reply_all_recipient"
      | "wrong_recipient"
      | "missing_attachment"
      | "reply_all"
      | "pii_secret"
      | "tone_mismatch"
      | "answer_coverage"
      | "commitment_candidate"
      | "send_time_note"
      | "unfilled_gap";
    DraftSafetySeverity: "info" | "warning" | "blocker";
    CalendarAttendee: {
      email: string;
      name?: string | null;
      partstat?: string | null;
      role?: string | null;
      rsvp?: boolean | null;
      uri?: string | null;
    };
    CalendarPerson: {
      email: string;
      name?: string | null;
      uri?: string | null;
    };
    CalendarPartstat: "needs_action" | "accepted" | "tentative" | "declined" | "delegated";
    SyncProgressData: {
      current: number;
      message: string;
      total?: number | null;
    };
    HumanizerHitData: {
      category: string;
      matched: string;
      suggestion?: string | null;
    };
    VoiceMatchConfidenceData: "low" | "medium" | "high";
    ScreenerQuestionData: {
      account_id: components["schemas"]["AccountId"];
      choices: components["schemas"]["ScreenerChoiceData"][];
      question: string;
      sender_email: string;
    };
    AskUnitSummary: {
      amount?: components["schemas"]["AskAmount"] | null;
      answer: components["schemas"]["AskAnswer"];
      author?: string | null;
      due?: components["schemas"]["AskDate"] | null;
      quote?: string | null;
      reference?: components["schemas"]["AskReference"] | null;
      span: components["schemas"]["AskSpan"];
      tags?: components["schemas"]["AskTags"] | null;
      unit: number;
      zone: number;
    };
    DraftAttachment: {
      account_id: components["schemas"]["AccountId"];
      content_id?: string | null;
      content_location?: string | null;
      draft_id: components["schemas"]["DraftId"];
      filename: string;
      id: components["schemas"]["DraftAttachmentId"];
      length_bytes: number;
      mime_type: string;
      sha256: string;
    };
    DraftContentSchema: {
      body_html?: string | null;
      body_markdown?: string | null;
      body_text?: string | null;
    };
    DraftRewriteOutcomeData: "applied" | "rejected" | "skipped";
    ScreenerChoiceData: {
      kind: components["schemas"]["SenderKindData"];
      label: string;
    };
    AskAmount: {
      currency: string;
      minor: number;
      span: components["schemas"]["AskSpan"];
      zone: number;
    };
    AskAnswer:
      | "asks_you"
      | "asks_you_to_reply"
      | "you_promised"
      | "you_asked_them"
      | "they_promised_you"
      | "nothing"
      | "not_sure";
    AskDate: {
      at: string;
      checked: boolean;
      span: components["schemas"]["AskSpan"];
      zone: number;
    };
    AskReference: {
      kind: string;
      span: components["schemas"]["AskSpan"];
      value: string;
      zone: number;
    };
    AskSpan: {
      end: number;
      start: number;
    };
    AskTags: {
      act: components["schemas"]["Act"];
      action: components["schemas"]["ActionKind"];
      actor: components["schemas"]["Actor"];
      amount?: number | null;
      due?: number | null;
      reference?: number | null;
      state: components["schemas"]["AskState"];
    };
    DraftAttachmentId: string;
    SenderKindData: "people" | "reading" | "paper_trail" | "screened_out";
    Act: "request" | "commitment" | "obligation" | "offer" | "question" | "information" | "pleasantry";
    ActionKind:
      | "pay"
      | "fix_payment"
      | "sign"
      | "verify"
      | "reply"
      | "send"
      | "provide"
      | "upload"
      | "book"
      | "attend"
      | "renew_or_cancel"
      | "register"
      | "contact"
      | "other";
    Actor: "owner" | "correspondent" | "third_party" | "everyone" | "nobody";
    AskState: "pending" | "done" | "failed" | "cancelled" | "conditional" | "hypothetical";
  };
  responses: never;
  parameters: never;
  requestBodies: never;
  headers: never;
  pathItems: never;
}
export type $defs = Record<string, never>;
export type operations = Record<string, never>;
