import type { Iamv1alpha1 } from '@scaleway/sdk'

export const orderByList: Iamv1alpha1.ListPoliciesRequestOrderBy[] = [
  'created_at_asc',
  'created_at_desc',
  'policy_name_asc',
  'policy_name_desc',
]
