import { List } from '@raycast/api'
import { orderByList } from './orderBy'

type SelectOrderProps = {
  setOrderBy: (newValue: string) => void
}

export const DropDownOrderBy = ({ setOrderBy }: SelectOrderProps) => (
  <List.Dropdown tooltip="Select OrderBy" storeValue onChange={setOrderBy}>
    <List.Dropdown.Section title="Select OrderBy">
      {orderByList.map(orderBy => (
        <List.Dropdown.Item key={orderBy} title={orderBy} value={orderBy} />
      ))}
    </List.Dropdown.Section>
  </List.Dropdown>
)
