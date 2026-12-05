import {Form} from "@raycast/api"
import {useFetchLists} from "../../api/hooks"
import {sortBy} from "lodash"
import {forwardRef, Ref, useEffect, useMemo} from "react"

interface Props {
  id?: string
  value?: string | undefined
  onChange?: (value: string | undefined) => void
  error?: string | undefined
}

export const ListPicker = forwardRef(
  ({value, onChange, id = "listId", error}: Props, ref: Ref<Form.Dropdown>) => {
    const {lists, isLoading} = useFetchLists()
    const sortedLists = useMemo(
      () => sortBy(lists, (list) => list.weight),
      [lists],
    )

    useEffect(() => {
      const defaultList = sortedLists.find((list) => list.isDefault)

      // Only seed the default once the lists are loaded and the field is empty,
      // so a user-chosen list is never overwritten.
      if (!isLoading && !value && defaultList) {
        onChange?.(defaultList.id)
      }
    }, [isLoading, sortedLists, value, onChange])

    return (
      <Form.Dropdown
        id={id}
        title="List"
        value={value}
        onChange={onChange}
        error={error}
        ref={ref}
      >
        {sortedLists.map((list) => (
          <Form.Dropdown.Item
            value={list.id}
            title={list.title}
            key={list.id}
          />
        ))}
      </Form.Dropdown>
    )
  },
)

ListPicker.displayName = "ListPicker"
