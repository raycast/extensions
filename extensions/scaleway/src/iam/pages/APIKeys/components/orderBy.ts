import type { Iamv1alpha1 } from '@scaleway/sdk'

export const orderByList: Iamv1alpha1.ListAPIKeysRequestOrderBy[] = [
  'access_key_asc',
  'access_key_desc',
  'created_at_asc',
  'created_at_desc',
  'expires_at_asc',
  'expires_at_desc',
  'updated_at_asc',
  'updated_at_desc',
]
