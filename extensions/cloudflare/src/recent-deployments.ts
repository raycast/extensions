import type Service from './service';
import type { Deployment, WorkerDeployment } from './service';

export interface PageDeploymentResult {
  product: 'pages';
  accountId: string;
  accountName: string;
  projectName: string;
  deployment: Deployment;
}

export interface WorkerDeploymentResult {
  product: 'workers';
  accountId: string;
  accountName: string;
  workerName: string;
  deployment: WorkerDeployment;
}

export type DeploymentResult = PageDeploymentResult | WorkerDeploymentResult;

export async function loadRecentDeployments(
  service: Service,
  products: 'all' | 'pages' | 'workers' = 'all',
): Promise<DeploymentResult[]> {
  const accounts = await service.listAccounts();
  const results = await Promise.all(
    accounts.map(async (account) => {
      const [pages, workers] = await Promise.all([
        products === 'workers' ? [] : service.listPages(account.id),
        products === 'pages' ? [] : service.listWorkers(account.id),
      ]);
      const [pageDeployments, workerDeployments] = await Promise.all([
        Promise.all(
          pages.map(async (page) =>
            (await service.listDeployments(account.id, page.name, 5)).map(
              (deployment): PageDeploymentResult => ({
                product: 'pages',
                accountId: account.id,
                accountName: account.name,
                projectName: page.name,
                deployment,
              }),
            ),
          ),
        ),
        Promise.all(
          workers.map(async (worker) =>
            (await service.listWorkerDeployments(account.id, worker.id))
              .slice(0, 5)
              .map(
                (deployment): WorkerDeploymentResult => ({
                  product: 'workers',
                  accountId: account.id,
                  accountName: account.name,
                  workerName: worker.id,
                  deployment,
                }),
              ),
          ),
        ),
      ]);
      return [...pageDeployments.flat(), ...workerDeployments.flat()];
    }),
  );

  return results
    .flat()
    .sort(
      (a, b) =>
        new Date(b.deployment.createdOn).getTime() -
        new Date(a.deployment.createdOn).getTime(),
    );
}
