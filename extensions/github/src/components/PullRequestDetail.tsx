import { Color, Detail, Icon } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { format } from "date-fns";

import { getGitHubClient } from "../api/githubClient";
import { PullRequestDetailsFieldsFragment, PullRequestFieldsFragment, UserFieldsFragment } from "../generated/graphql";
import { pluralize, RevalidateList } from "../helpers";
import { getPullRequestAuthor, getPullRequestStatus } from "../helpers/pull-request";
import { getCheckStatePresentation } from "../helpers/pull-request-checks";
import { getPullRequestReviewerGroups, getPullRequestReviewStatus } from "../helpers/pull-request-reviews";
import { getGitHubUser } from "../helpers/users";
import { useViewer } from "../hooks/useViewer";

import PullRequestActions from "./PullRequestActions";

type PullRequestDetailProps = {
  initialPullRequest: PullRequestFieldsFragment;
  viewer?: UserFieldsFragment;
  mutateList?: RevalidateList;
  /** Rendered as the command's root view, where Raycast already shows the command title. */
  isRoot?: boolean;
};

export default function PullRequestDetail({ initialPullRequest, mutateList, isRoot = false }: PullRequestDetailProps) {
  const { github } = getGitHubClient();

  const viewer = useViewer();

  const {
    data: pullRequest,
    isLoading,
    mutate: mutateDetail,
  } = useCachedPromise(
    async (pullRequestId) => {
      const pullRequestDetail = await github.pullRequestDetails({ nodeId: pullRequestId });
      return pullRequestDetail.node as PullRequestDetailsFieldsFragment;
    },
    [initialPullRequest.id],
    { initialData: initialPullRequest },
  );

  let markdown = `# ${pullRequest.title}`;
  if (pullRequest?.body) {
    markdown += `\n\n${pullRequest.body}`;
  }

  const status = getPullRequestStatus(pullRequest);
  const reviewStatus = getPullRequestReviewStatus(pullRequest);
  const checks = getCheckStatePresentation(pullRequest.commits.nodes?.[0]?.commit.statusCheckRollup?.state);
  const author = getPullRequestAuthor(pullRequest);
  const reviewerGroups = getPullRequestReviewerGroups(pullRequest);

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      navigationTitle={isRoot ? undefined : `#${pullRequest.number}`}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Repository" text={pullRequest.repository.nameWithOwner} />

          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item {...status} />
            {pullRequest.autoMergeRequest && <Detail.Metadata.TagList.Item text="Auto-merge" color={Color.Yellow} />}
          </Detail.Metadata.TagList>

          {reviewStatus ? (
            <Detail.Metadata.Label
              title="Review"
              text={reviewStatus.text}
              icon={{ source: Icon[reviewStatus.icon], tintColor: Color[reviewStatus.color] }}
            />
          ) : null}

          {checks ? <Detail.Metadata.Label title="Checks" text={checks.text} icon={Icon[checks.icon]} /> : null}

          <Detail.Metadata.Label title="From" text={pullRequest.headRef?.name ?? pullRequest.headRefName} />

          {pullRequest.baseRef ? (
            <Detail.Metadata.Label title="Into" text={pullRequest.baseRef?.name ?? pullRequest.baseRefName} />
          ) : null}

          {pullRequest.additions && pullRequest.deletions ? (
            <Detail.Metadata.Label title="Code Changes" text={`+${pullRequest.additions}  -${pullRequest.deletions}`} />
          ) : null}

          {pullRequest.createdAt ? (
            <Detail.Metadata.Label title="Created" text={format(new Date(pullRequest.createdAt), "dd MMM")} />
          ) : null}

          <Detail.Metadata.Label title="Author" {...author} />

          {reviewerGroups.changesRequested.length > 0 ? (
            <Detail.Metadata.TagList title="Changes Requested">
              {reviewerGroups.changesRequested.map((reviewer) => (
                <Detail.Metadata.TagList.Item key={reviewer.id} {...getGitHubUser(reviewer)} color={Color.Red} />
              ))}
            </Detail.Metadata.TagList>
          ) : null}

          {reviewerGroups.approved.length > 0 ? (
            <Detail.Metadata.TagList title="Approved">
              {reviewerGroups.approved.map((reviewer) => (
                <Detail.Metadata.TagList.Item key={reviewer.id} {...getGitHubUser(reviewer)} color={Color.Green} />
              ))}
            </Detail.Metadata.TagList>
          ) : null}

          {reviewerGroups.commented.length > 0 ? (
            <Detail.Metadata.TagList title="Commented">
              {reviewerGroups.commented.map((reviewer) => (
                <Detail.Metadata.TagList.Item key={reviewer.id} {...getGitHubUser(reviewer)} color={Color.Blue} />
              ))}
            </Detail.Metadata.TagList>
          ) : null}

          {reviewerGroups.pending.length > 0 ? (
            <Detail.Metadata.TagList title="Pending Review">
              {reviewerGroups.pending.map((reviewer) => (
                <Detail.Metadata.TagList.Item key={reviewer.id} {...getGitHubUser(reviewer)} color={Color.Yellow} />
              ))}
            </Detail.Metadata.TagList>
          ) : null}

          {pullRequest.assignees && pullRequest.assignees.totalCount > 0 ? (
            <Detail.Metadata.TagList title={pluralize(pullRequest.assignees.totalCount, "Assignee")}>
              {pullRequest.assignees.nodes?.map((assignee) => {
                if (!assignee) {
                  return null;
                }
                const user = getGitHubUser(assignee);

                return <Detail.Metadata.TagList.Item key={assignee.id} {...user} />;
              })}
            </Detail.Metadata.TagList>
          ) : null}

          {pullRequest.labels && pullRequest.labels.totalCount > 0 ? (
            <Detail.Metadata.TagList title={pluralize(pullRequest.labels.totalCount, "Label")}>
              {pullRequest.labels.nodes?.map((label) => {
                if (!label) {
                  return null;
                }

                return <Detail.Metadata.TagList.Item key={label.id} text={label.name} color={label.color} />;
              })}
            </Detail.Metadata.TagList>
          ) : null}

          {pullRequest.projectsV2 && pullRequest.projectsV2.totalCount > 0 ? (
            <Detail.Metadata.TagList title={pluralize(pullRequest.projectsV2.totalCount, "Project")}>
              {pullRequest.projectsV2.nodes?.map((project) => {
                if (!project) {
                  return null;
                }

                return <Detail.Metadata.TagList.Item key={project.id} text={project.title} />;
              })}
            </Detail.Metadata.TagList>
          ) : null}

          {pullRequest.milestone ? (
            <Detail.Metadata.Label title="Milestone" text={pullRequest.milestone.title} />
          ) : null}
        </Detail.Metadata>
      }
      actions={
        <PullRequestActions
          pullRequest={pullRequest}
          viewer={viewer}
          mutateList={mutateList}
          mutateDetail={mutateDetail}
        />
      }
    />
  );
}
