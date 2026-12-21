import { Form, showToast, Toast, type LaunchProps } from "@raycast/api";
import { useForm } from "@raycast/utils";
import {
  AccountsSection,
  DatesSection,
  EngagementSection,
  FiltersSection,
  WordsSection,
} from "./components/form-sections";
import { SearchActions } from "./components/search-actions";
import {
  chooseAdvancedSearchResultsTab,
  chooseInitialAdvancedSearchValues,
} from "./features/advanced-search-launch-context";
import { describeSearchProblem, NOTHING_TO_SEARCH, SEARCH_LINK_DID_NOT_OPEN } from "./features/failure-messages";
import {
  convertFormToSearchConditions,
  validateMinimumCountText,
  type AdvancedSearchDraft,
  type AdvancedSearchValues,
} from "./features/search-form";
import { buildSearch, type ResultsTab } from "./features/search-link";
import { findProblemsInSearchConditions } from "./features/search-problems";
import { writeSearchQuery } from "./features/search-query";
import { openSearchLinkAndCloseMainWindow } from "./lib/open-search-link";
import { readPreferredTab } from "./lib/preferences";

async function openSearchFromForm(values: AdvancedSearchValues, resultsTab: ResultsTab): Promise<boolean> {
  const conditions = convertFormToSearchConditions(values);
  const [firstProblem] = findProblemsInSearchConditions(conditions);
  if (firstProblem !== undefined) {
    await showToast({ style: Toast.Style.Failure, title: describeSearchProblem(firstProblem) });
    return false;
  }
  const builtSearch = buildSearch(writeSearchQuery(conditions), resultsTab);
  if (builtSearch === null) {
    await showToast({ style: Toast.Style.Failure, title: NOTHING_TO_SEARCH });
    return false;
  }
  const hasOpened = await openSearchLinkAndCloseMainWindow(builtSearch.searchLink);
  if (!hasOpened) {
    await showToast({ style: Toast.Style.Failure, title: SEARCH_LINK_DID_NOT_OPEN });
    return false;
  }
  return true;
}

export default function AdvancedSearchCommand(
  props: LaunchProps<{ draftValues: AdvancedSearchDraft; launchContext?: Record<string, unknown> }>,
) {
  const preferredTab = readPreferredTab();
  const primaryResultsTab = chooseAdvancedSearchResultsTab(props.launchContext, preferredTab);
  // useForm's onSubmit cannot learn which results tab was chosen, so it only reports valid fields.
  const {
    handleSubmit: validateForm,
    itemProps,
    values,
  } = useForm<AdvancedSearchValues>({
    initialValues: chooseInitialAdvancedSearchValues(props.launchContext, props.draftValues),
    validation: {
      minReplies: validateMinimumCountText,
      minLikes: validateMinimumCountText,
      minReposts: validateMinimumCountText,
    },
    onSubmit: () => true,
  });
  async function openSearchIfFormIsValid(submitted: AdvancedSearchValues, resultsTab: ResultsTab): Promise<boolean> {
    const isValid = await validateForm(submitted);
    if (isValid !== true) return false;
    return openSearchFromForm(submitted, resultsTab);
  }
  const builtSearch = buildSearch(writeSearchQuery(convertFormToSearchConditions(values)), primaryResultsTab);

  return (
    <Form
      enableDrafts
      actions={
        <SearchActions
          builtSearch={builtSearch}
          primaryResultsTab={primaryResultsTab}
          onSearch={openSearchIfFormIsValid}
        />
      }
    >
      <WordsSection itemProps={itemProps} />
      <AccountsSection itemProps={itemProps} />
      <FiltersSection itemProps={itemProps} />
      <EngagementSection itemProps={itemProps} />
      <DatesSection itemProps={itemProps} />
    </Form>
  );
}
