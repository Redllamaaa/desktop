import * as React from 'react'

import { RepositoryListItem } from './repository-list-item'
import {
  groupRepositories,
  IRepositoryListItem,
  Repositoryish,
  RepositoryGroupIdentifier,
  KnownRepositoryGroup,
  makeRecentRepositoriesGroup,
} from './group-repositories'
import {
  getRepositoryCategoryLabel,
  getRepositoryCategoryPath,
  isRepositoryCategoryDescendant,
  IRepositoryCategorySettings,
} from '../../models/repository-category'
import { IFilterListGroup } from '../lib/filter-list'
import { IMatches } from '../../lib/fuzzy-find'
import { ILocalRepositoryState, Repository } from '../../models/repository'
import { Dispatcher } from '../dispatcher'
import { Button } from '../lib/button'
import { Octicon } from '../octicons'
import * as octicons from '../octicons/octicons.generated'
import { showContextualMenu } from '../../lib/menu-item'
import { IMenuItem } from '../../lib/menu-item'
import { PopupType } from '../../models/popup'
import { encodePathAsUrl } from '../../lib/path'
import { TooltippedContent } from '../lib/tooltipped-content'
import memoizeOne from 'memoize-one'
import { KeyboardShortcut } from '../keyboard-shortcut/keyboard-shortcut'
import { generateRepositoryListContextMenu } from '../repositories-list/repository-list-item-context-menu'
import { SectionFilterList } from '../lib/section-filter-list'

const BlankSlateImage = encodePathAsUrl(__dirname, 'static/empty-no-repo.svg')

const recentRepositoriesThreshold = 7

interface IRepositoriesListProps {
  readonly selectedRepository: Repositoryish | null
  readonly repositories: ReadonlyArray<Repositoryish>
  readonly repositoryCategorySettings: IRepositoryCategorySettings
  readonly recentRepositories: ReadonlyArray<number>

  /** A cache of the latest repository state values, keyed by the repository id */
  readonly localRepositoryStateLookup: ReadonlyMap<
    number,
    ILocalRepositoryState
  >

  /** Called when a repository has been selected. */
  readonly onSelectionChanged: (repository: Repositoryish) => void

  /** Whether the user has enabled the setting to confirm removing a repository from the app */
  readonly askForConfirmationOnRemoveRepository: boolean

  /** Called when the repository should be removed. */
  readonly onRemoveRepository: (repository: Repositoryish) => void

  /** Called when the repository should be shown in Finder/Explorer/File Manager. */
  readonly onShowRepository: (repository: Repositoryish) => void

  /** Called when the repository should be opened on GitHub in the default web browser. */
  readonly onViewOnGitHub: (repository: Repositoryish) => void

  /** Called when the repository should be shown in the shell. */
  readonly onOpenInShell: (repository: Repositoryish) => void

  /** Called when the repository should be opened in an external editor */
  readonly onOpenInExternalEditor: (repository: Repositoryish) => void

  /** The current external editor selected by the user */
  readonly externalEditorLabel?: string

  /** The label for the user's preferred shell. */
  readonly shellLabel?: string

  /** The callback to fire when the filter text has changed */
  readonly onFilterTextChanged: (text: string) => void

  /** The text entered by the user to filter their repository list */
  readonly filterText: string

  readonly dispatcher: Dispatcher
}

interface IRepositoriesListState {
  readonly newRepositoryMenuExpanded: boolean
  readonly collapsedCategoryIds: ReadonlySet<string>
}

const RowHeight = 29

/**
 * Iterate over all groups until a list item is found that matches
 * the id of the provided repository.
 */
function findMatchingListItem(
  groups: ReadonlyArray<IFilterListGroup<IRepositoryListItem>>,
  selectedRepository: Repositoryish | null
) {
  if (selectedRepository !== null) {
    for (const group of groups) {
      for (const item of group.items) {
        if (item.repository.id === selectedRepository.id) {
          return item
        }
      }
    }
  }

  return null
}

/** The list of user-added repositories. */
export class RepositoriesList extends React.Component<
  IRepositoriesListProps,
  IRepositoriesListState
> {
  /**
   * A memoized function for grouping repositories for display
   * in the FilterList. The group will not be recomputed as long
   * as the provided list of repositories is equal to the last
   * time the method was called (reference equality).
   */
  private getRepositoryGroups = memoizeOne(
    (
      repositories: ReadonlyArray<Repositoryish> | null,
      localRepositoryStateLookup: ReadonlyMap<number, ILocalRepositoryState>,
      categorySettings: IRepositoryCategorySettings,
      collapsedCategoryIds: ReadonlySet<string>,
      filterText: string
    ) =>
      repositories === null
        ? []
        : groupRepositories(
            repositories,
            localRepositoryStateLookup,
            categorySettings,
            collapsedCategoryIds,
            filterText
          )
  )

  /**
   * A memoized function for finding the selected list item based
   * on an IAPIRepository instance. The selected item will not be
   * recomputed as long as the provided list of repositories and
   * the selected data object is equal to the last time the method
   * was called (reference equality).
   *
   * See findMatchingListItem for more details.
   */
  private getSelectedListItem = memoizeOne(findMatchingListItem)

  public constructor(props: IRepositoriesListProps) {
    super(props)

    this.state = {
      newRepositoryMenuExpanded: false,
      collapsedCategoryIds: new Set<string>(),
    }
  }

  private renderItem = (item: IRepositoryListItem, matches: IMatches) => {
    const repository = item.repository
    return (
      <RepositoryListItem
        key={repository.id}
        repository={repository}
        needsDisambiguation={item.needsDisambiguation}
        matches={matches}
        aheadBehind={item.aheadBehind}
        changedFilesCount={item.changedFilesCount}
        indentLevel={item.indentLevel}
      />
    )
  }

  private getGroupLabel(identifier: RepositoryGroupIdentifier) {
    if (identifier === KnownRepositoryGroup.NonGitHub) {
      return 'Uncategorized'
    } else {
      return identifier
    }
  }

  private isCategoryGroup(identifier: string) {
    return identifier.startsWith('category:')
  }

  private getCategoryIdFromGroup(identifier: string) {
    return this.isCategoryGroup(identifier)
      ? identifier.slice('category:'.length)
      : null
  }

  private toggleCategory = (categoryId: string) => {
    const collapsedCategoryIds = new Set(this.state.collapsedCategoryIds)
    if (collapsedCategoryIds.has(categoryId)) {
      collapsedCategoryIds.delete(categoryId)
    } else {
      collapsedCategoryIds.add(categoryId)
    }
    this.setState({ collapsedCategoryIds })
  }

  private renderGroupHeader = (id: string) => {
    const identifier = id as RepositoryGroupIdentifier
    const label = this.getGroupLabel(identifier)
    const categoryId = this.getCategoryIdFromGroup(id)
    const categoryPath =
      categoryId === null
        ? []
        : getRepositoryCategoryPath(
            this.props.repositoryCategorySettings,
            categoryId
          )
    const category = categoryPath[categoryPath.length - 1]
    const categoryLabel = categoryPath.map(item => item.name).join(' / ')
    const isFiltering = this.props.filterText.trim().length > 0
    const isCollapsed =
      categoryId !== null &&
      !isFiltering &&
      this.state.collapsedCategoryIds.has(categoryId)

    return (
      <TooltippedContent
        key={identifier}
        className="filter-list-group-header"
        tooltip={categoryLabel || label}
        onlyWhenOverflowed={true}
        tagName="div"
      >
        {categoryId !== null && category !== undefined ? (
          <button
            type="button"
            className="repository-category-header-button"
            style={{ paddingLeft: `${(categoryPath.length - 1) * 14}px` }}
            aria-expanded={!isCollapsed}
            aria-disabled={isFiltering}
            data-category-id={categoryId}
            onClick={this.onCategoryHeaderClick}
            onContextMenu={this.onCategoryHeaderContextMenu}
          >
            <Octicon
              symbol={
                isCollapsed ? octicons.chevronRight : octicons.chevronDown
              }
            />
            {category.name}
          </button>
        ) : (
          label
        )}
      </TooltippedContent>
    )
  }

  private onItemClick = (item: IRepositoryListItem) => {
    const hasIndicator =
      item.changedFilesCount > 0 ||
      (item.aheadBehind !== null
        ? item.aheadBehind.ahead > 0 || item.aheadBehind.behind > 0
        : false)
    this.props.dispatcher.recordRepoClicked(hasIndicator)
    this.props.onSelectionChanged(item.repository)
  }

  private onItemContextMenu = (
    item: IRepositoryListItem,
    event: React.MouseEvent<HTMLDivElement>
  ) => {
    event.preventDefault()

    const items = generateRepositoryListContextMenu({
      onRemoveRepository: this.props.onRemoveRepository,
      onShowRepository: this.props.onShowRepository,
      onOpenInShell: this.props.onOpenInShell,
      onOpenInExternalEditor: this.props.onOpenInExternalEditor,
      askForConfirmationOnRemoveRepository:
        this.props.askForConfirmationOnRemoveRepository,
      externalEditorLabel: this.props.externalEditorLabel,
      onChangeRepositoryAlias: this.onChangeRepositoryAlias,
      onRemoveRepositoryAlias: this.onRemoveRepositoryAlias,
      onViewOnGitHub: this.props.onViewOnGitHub,
      repository: item.repository,
      shellLabel: this.props.shellLabel,
      categorySettings: this.props.repositoryCategorySettings,
      onMoveRepositoryToCategory: (repository, categoryId) =>
        this.props.dispatcher.moveRepositoryToCategory(
          repository.id,
          categoryId
        ),
      onCreateRepositoryCategory: () => this.showRepositoryCategoryDialog(null),
    })

    showContextualMenu(items)
  }

  private getItemAriaLabel = (item: IRepositoryListItem) => item.repository.name
  private getGroupAriaLabelGetter =
    (groups: ReadonlyArray<IFilterListGroup<IRepositoryListItem>>) =>
    (group: number) => {
      const identifier = groups[group].identifier
      const categoryId = this.getCategoryIdFromGroup(identifier)
      return categoryId === null
        ? this.getGroupLabel(identifier as RepositoryGroupIdentifier)
        : getRepositoryCategoryLabel(
            this.props.repositoryCategorySettings,
            categoryId
          )
    }

  public render() {
    const baseGroups = this.getRepositoryGroups(
      this.props.repositories,
      this.props.localRepositoryStateLookup,
      this.props.repositoryCategorySettings,
      this.state.collapsedCategoryIds,
      this.props.filterText
    )

    const groups =
      this.props.repositories.length > recentRepositoriesThreshold
        ? [
            makeRecentRepositoriesGroup(
              this.props.recentRepositories,
              this.props.repositories,
              this.props.localRepositoryStateLookup
            ),
            ...baseGroups,
          ]
        : baseGroups

    const selectedItem =
      this.getSelectedListItem(baseGroups, this.props.selectedRepository) ??
      this.getSelectedListItem(groups, this.props.selectedRepository)

    return (
      <div className="repository-list">
        <SectionFilterList<IRepositoryListItem>
          rowHeight={RowHeight}
          selectedItem={selectedItem}
          filterText={this.props.filterText}
          onFilterTextChanged={this.props.onFilterTextChanged}
          renderItem={this.renderItem}
          renderGroupHeader={this.renderGroupHeader}
          onItemClick={this.onItemClick}
          renderPostFilter={this.renderPostFilter}
          renderNoItems={this.renderNoItems}
          groups={groups}
          invalidationProps={{
            repositories: this.props.repositories,
            filterText: this.props.filterText,
            repositoryCategorySettings: this.props.repositoryCategorySettings,
            collapsedCategoryIds: this.state.collapsedCategoryIds,
          }}
          onItemContextMenu={this.onItemContextMenu}
          getGroupAriaLabel={this.getGroupAriaLabelGetter(groups)}
          getItemAriaLabel={this.getItemAriaLabel}
        />
      </div>
    )
  }

  private renderPostFilter = () => {
    return (
      <Button
        className="new-repository-button"
        onClick={this.onNewRepositoryButtonClick}
        ariaExpanded={this.state.newRepositoryMenuExpanded}
        onKeyDown={this.onNewRepositoryButtonKeyDown}
      >
        Add
        <Octicon symbol={octicons.triangleDown} />
      </Button>
    )
  }

  private onNewRepositoryButtonKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>
  ) => {
    if (event.key === 'ArrowDown') {
      this.onNewRepositoryButtonClick()
    }
  }

  private renderNoItems = () => {
    return (
      <div className="no-items no-results-found">
        <img src={BlankSlateImage} className="blankslate-image" alt="" />
        <div className="title">Sorry, I can't find that repository</div>

        <div className="protip">
          ProTip! Press{' '}
          <div className="kbd-shortcut">
            <KeyboardShortcut darwinKeys={['⌘', 'O']} keys={['Ctrl', 'O']} />
          </div>{' '}
          to quickly add a local repository, and{' '}
          <div className="kbd-shortcut">
            <KeyboardShortcut
              darwinKeys={['⇧', '⌘', 'O']}
              keys={['Ctrl', 'Shift', 'O']}
            />
          </div>{' '}
          to clone from anywhere within the app
        </div>
      </div>
    )
  }

  private onNewRepositoryButtonClick = () => {
    const items: IMenuItem[] = [
      {
        label: __DARWIN__ ? 'Clone Repository…' : 'Clone repository…',
        action: this.onCloneRepository,
      },
      {
        label: __DARWIN__ ? 'Create New Repository…' : 'Create new repository…',
        action: this.onCreateNewRepository,
      },
      {
        label: __DARWIN__
          ? 'Add Existing Repository…'
          : 'Add existing repository…',
        action: this.onAddExistingRepository,
      },
      { type: 'separator' },
      {
        label: 'Create category…',
        action: () => this.showRepositoryCategoryDialog(null),
      },
    ]

    this.setState({ newRepositoryMenuExpanded: true })
    showContextualMenu(items).then(() => {
      this.setState({ newRepositoryMenuExpanded: false })
    })
  }

  private onCloneRepository = () => {
    this.props.dispatcher.showPopup({
      type: PopupType.CloneRepository,
      initialURL: null,
    })
  }

  private onAddExistingRepository = () => {
    this.props.dispatcher.showPopup({ type: PopupType.AddRepository })
  }

  private onCreateNewRepository = () => {
    this.props.dispatcher.showPopup({ type: PopupType.CreateRepository })
  }

  private onChangeRepositoryAlias = (repository: Repository) => {
    this.props.dispatcher.showPopup({
      type: PopupType.ChangeRepositoryAlias,
      repository,
    })
  }

  private onRemoveRepositoryAlias = (repository: Repository) => {
    this.props.dispatcher.changeRepositoryAlias(repository, null)
  }

  private showRepositoryCategoryDialog = (parentId: string | null) => {
    this.props.dispatcher.showPopup({
      type: PopupType.RepositoryCategory,
      name: '',
      parentId,
    })
  }

  private onCategoryHeaderClick = (
    event: React.MouseEvent<HTMLButtonElement>
  ) => {
    const categoryId = event.currentTarget.dataset.categoryId
    if (categoryId !== undefined && this.props.filterText.trim().length === 0) {
      this.toggleCategory(categoryId)
    }
  }

  private onCategoryHeaderContextMenu = (
    event: React.MouseEvent<HTMLButtonElement>
  ) => {
    event.preventDefault()
    event.stopPropagation()

    const settings = this.props.repositoryCategorySettings
    const category = settings.categories.find(
      c => c.id === event.currentTarget.dataset.categoryId
    )
    if (category === undefined) {
      return
    }
    const possibleParents = settings.categories.filter(
      candidate =>
        candidate.id !== category.id &&
        !isRepositoryCategoryDescendant(settings, category.id, candidate.id)
    )
    const moveItems: IMenuItem[] = [
      {
        label: 'Top level',
        action: () =>
          this.props.dispatcher.moveRepositoryCategory(category.id, null),
      },
      ...possibleParents.map(parent => ({
        label: getRepositoryCategoryLabel(settings, parent.id),
        action: () =>
          this.props.dispatcher.moveRepositoryCategory(category.id, parent.id),
      })),
    ]

    showContextualMenu([
      {
        label: 'Add subcategory…',
        action: () => this.showRepositoryCategoryDialog(category.id),
      },
      {
        label: 'Rename category…',
        action: () =>
          this.props.dispatcher.showPopup({
            type: PopupType.RepositoryCategory,
            name: category.name,
            categoryId: category.id,
          }),
      },
      { label: 'Move category to', submenu: moveItems },
      { type: 'separator' },
      {
        label: 'Delete category',
        action: () =>
          this.props.dispatcher.deleteRepositoryCategory(category.id),
      },
    ])
  }
}
