import * as React from 'react'

import { Dispatcher } from '../dispatcher'
import { Dialog, DialogContent, DialogFooter } from '../dialog'
import { OkCancelButtonGroup } from '../dialog/ok-cancel-button-group'
import { TextBox } from '../lib/text-box'

interface IRepositoryCategoryDialogProps {
  readonly dispatcher: Dispatcher
  readonly onDismissed: () => void
  readonly name: string
  readonly categoryId?: string
  readonly parentId?: string | null
}

interface IRepositoryCategoryDialogState {
  readonly name: string
}

export class RepositoryCategoryDialog extends React.Component<
  IRepositoryCategoryDialogProps,
  IRepositoryCategoryDialogState
> {
  public constructor(props: IRepositoryCategoryDialogProps) {
    super(props)
    this.state = { name: props.name }
  }

  public render() {
    const isRename = this.props.categoryId !== undefined
    const verb = isRename ? 'Rename' : 'Create'

    return (
      <Dialog
        id="repository-category"
        title={
          __DARWIN__
            ? `${verb} Repository Category`
            : `${verb} repository category`
        }
        ariaDescribedBy="repository-category-description"
        onDismissed={this.props.onDismissed}
        onSubmit={this.onSubmit}
      >
        <DialogContent>
          <p id="repository-category-description">
            {isRename
              ? 'Choose a new name for this category.'
              : 'Choose a name for the new category.'}
          </p>
          <p>
            <TextBox
              ariaLabel="Category name"
              value={this.state.name}
              onValueChanged={this.onNameChanged}
            />
          </p>
        </DialogContent>

        <DialogFooter>
          <OkCancelButtonGroup
            okButtonText={__DARWIN__ ? `${verb} Category` : `${verb} category`}
            okButtonDisabled={this.state.name.trim().length === 0}
          />
        </DialogFooter>
      </Dialog>
    )
  }

  private onNameChanged = (name: string) => {
    this.setState({ name })
  }

  private onSubmit = () => {
    if (this.props.categoryId === undefined) {
      this.props.dispatcher.createRepositoryCategory(
        this.state.name,
        this.props.parentId ?? null
      )
    } else {
      this.props.dispatcher.renameRepositoryCategory(
        this.props.categoryId,
        this.state.name
      )
    }

    this.props.onDismissed()
  }
}
