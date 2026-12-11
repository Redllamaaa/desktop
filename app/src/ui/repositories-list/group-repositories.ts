import {
  Repository,
  ILocalRepositoryState,
  nameOf,
} from '../../models/repository'
import { CloningRepository } from '../../models/cloning-repository'
import { caseInsensitiveCompare } from '../../lib/compare'
import { IFilterListGroup, IFilterListItem } from '../lib/filter-list'
import { IAheadBehind } from '../../models/branch'
import {
  EmptyRepositoryCategorySettings,
  getRepositoryCategoryPath,
  IRepositoryCategory,
  IRepositoryCategorySettings,
} from '../../models/repository-category'

/** Reserved identifiers for built-in repository sections. */
export enum KnownRepositoryGroup {
  NonGitHub = '_Non-GitHub_',
}

export type RepositoryGroupIdentifier = KnownRepositoryGroup | string

export type Repositoryish = Repository | CloningRepository

export interface IRepositoryListItem extends IFilterListItem {
  readonly text: ReadonlyArray<string>
  readonly id: string
  readonly repository: Repositoryish
  readonly needsDisambiguation: boolean
  readonly aheadBehind: IAheadBehind | null
  readonly changedFilesCount: number
  readonly indentLevel: number
}

const fallbackValue = {
  changedFilesCount: 0,
  aheadBehind: null,
}

export function groupRepositories(
  repositories: ReadonlyArray<Repositoryish>,
  localRepositoryStateLookup: ReadonlyMap<number, ILocalRepositoryState>,
  categorySettings: IRepositoryCategorySettings = EmptyRepositoryCategorySettings,
  collapsedCategoryIds: ReadonlySet<string> = new Set<string>(),
  filterText: string = ''
): ReadonlyArray<IFilterListGroup<IRepositoryListItem>> {
  const groups = new Array<IFilterListGroup<IRepositoryListItem>>()
  const categoryById = new Map(
    categorySettings.categories.map(
      category => [category.id, category] as const
    )
  )
  const childrenByParent = new Map<string | null, Array<IRepositoryCategory>>()
  for (const category of categorySettings.categories) {
    const parentId =
      category.parentId !== null && categoryById.has(category.parentId)
        ? category.parentId
        : null
    const siblings = childrenByParent.get(parentId) ?? []
    siblings.push(category)
    childrenByParent.set(parentId, siblings)
  }

  const repositoryByCategory = new Map<string, Array<Repositoryish>>()
  const uncategorized = new Array<Repositoryish>()
  for (const repository of repositories) {
    if (!(repository instanceof Repository)) {
      uncategorized.push(repository)
      continue
    }

    const categoryId = categorySettings.repositoryCategoryLookup[repository.id]
    if (categoryId === undefined || !categoryById.has(categoryId)) {
      uncategorized.push(repository)
      continue
    }

    const assigned = repositoryByCategory.get(categoryId) ?? []
    assigned.push(repository)
    repositoryByCategory.set(categoryId, assigned)
  }

  const isFiltering = filterText.trim().length > 0
  const itemsByCategory = new Map<string, ReadonlyArray<IRepositoryListItem>>()
  for (const category of categorySettings.categories) {
    itemsByCategory.set(
      category.id,
      makeRepositoryListItems(
        repositoryByCategory.get(category.id) ?? [],
        localRepositoryStateLookup,
        getRepositoryCategoryPath(categorySettings, category.id).map(
          parent => parent.name
        )
      )
    )
  }

  const addCategory = (category: IRepositoryCategory) => {
    const isCollapsed = !isFiltering && collapsedCategoryIds.has(category.id)
    groups.push({
      identifier: `category:${category.id}`,
      items: isCollapsed ? [] : itemsByCategory.get(category.id) ?? [],
      showWhenEmpty: !isFiltering,
    })

    if (!isCollapsed) {
      for (const child of childrenByParent.get(category.id) ?? []) {
        addCategory(child)
      }
    }
  }

  for (const category of childrenByParent.get(null) ?? []) {
    addCategory(category)
  }

  const uncategorizedItems = makeRepositoryListItems(
    uncategorized,
    localRepositoryStateLookup
  )
  groups.push({
    identifier: KnownRepositoryGroup.NonGitHub,
    items: uncategorizedItems,
    showWhenEmpty: !isFiltering,
  })

  return groups
}

function makeRepositoryListItems(
  repositories: ReadonlyArray<Repositoryish>,
  localRepositoryStateLookup: ReadonlyMap<number, ILocalRepositoryState>,
  categoryPath: ReadonlyArray<string> = [],
  sort: boolean = true
): ReadonlyArray<IRepositoryListItem> {
  const orderedRepositories = sort
    ? [...repositories].sort((x, y) =>
        caseInsensitiveCompare(repositorySortingKey(x), repositorySortingKey(y))
      )
    : repositories
  const names = new Map<string, number>()
  for (const repository of orderedRepositories) {
    const key = repositorySortingKey(repository).toLocaleLowerCase()
    names.set(key, (names.get(key) ?? 0) + 1)
  }

  return orderedRepositories.map(repository => {
    const { aheadBehind, changedFilesCount } =
      localRepositoryStateLookup.get(repository.id) || fallbackValue
    const categoryPathText = categoryPath.join(' / ')
    const repositoryText =
      repository instanceof Repository
        ? [
            repository.alias ?? repository.name,
            [categoryPathText, nameOf(repository)]
              .filter(text => text.length > 0)
              .join(' '),
          ]
        : categoryPathText.length > 0
        ? [repository.name, categoryPathText]
        : [repository.name]

    return {
      text: repositoryText,
      id: repository.id.toString(),
      repository,
      needsDisambiguation:
        (names.get(repositorySortingKey(repository).toLocaleLowerCase()) ?? 0) >
        1,
      aheadBehind,
      changedFilesCount,
      indentLevel: categoryPath.length,
    }
  })
}

/**
 * Creates the group `Recent` of repositories recently opened for use with `FilterList` component
 *
 * @param recentRepositories list of recent repositories' ids
 * @param repositories full list of repositories (we use this to get data about the `recentRepositories`)
 * @param localRepositoryStateLookup cache of local state about full list of repositories (we use this to get data about the `recentRepositories`)
 */
export function makeRecentRepositoriesGroup(
  recentRepositories: ReadonlyArray<number>,
  repositories: ReadonlyArray<Repositoryish>,
  localRepositoryStateLookup: ReadonlyMap<number, ILocalRepositoryState>
): IFilterListGroup<IRepositoryListItem> {
  const repositoriesById = new Map(
    repositories.map(repository => [repository.id, repository] as const)
  )
  const items = makeRepositoryListItems(
    recentRepositories
      .map(id => repositoriesById.get(id))
      .filter(
        (repository): repository is Repositoryish => repository !== undefined
      ),
    localRepositoryStateLookup,
    [],
    false
  )

  return {
    identifier: 'Recent',
    items,
  }
}

// Use either the configured alias or the repository name when sorting the
// repository list.
const repositorySortingKey = (r: Repositoryish) =>
  r instanceof Repository && r.alias !== null ? r.alias : r.name
