import uuid from 'uuid'

export interface IRepositoryCategory {
  readonly id: string
  readonly name: string
  readonly parentId: string | null
}

export interface IRepositoryCategorySettings {
  readonly categories: ReadonlyArray<IRepositoryCategory>
  readonly repositoryCategoryLookup: Readonly<Record<number, string>>
}

export const RepositoryCategoriesKey = 'repository-categories'

export const EmptyRepositoryCategorySettings: IRepositoryCategorySettings = {
  categories: [],
  repositoryCategoryLookup: {},
}

/** Load and sanitize category settings so corrupt local data never hides repos. */
export function parseRepositoryCategorySettings(
  value: unknown
): IRepositoryCategorySettings {
  if (value === null || typeof value !== 'object') {
    return EmptyRepositoryCategorySettings
  }

  const raw = value as Partial<IRepositoryCategorySettings>
  if (!Array.isArray(raw.categories)) {
    return EmptyRepositoryCategorySettings
  }

  const categories: Array<IRepositoryCategory> = []
  const seenIds = new Set<string>()
  for (const item of raw.categories) {
    if (
      item === null ||
      typeof item !== 'object' ||
      typeof item.id !== 'string' ||
      item.id.length === 0 ||
      typeof item.name !== 'string' ||
      item.name.trim().length === 0 ||
      (item.parentId !== null && typeof item.parentId !== 'string') ||
      seenIds.has(item.id)
    ) {
      continue
    }

    seenIds.add(item.id)
    categories.push({
      id: item.id,
      name: item.name.trim(),
      parentId: item.parentId,
    })
  }

  const categoryIds = new Set(categories.map(category => category.id))
  const normalizedCategories: Array<{
    id: string
    name: string
    parentId: string | null
  }> = categories.map(category => ({
    ...category,
    parentId:
      category.parentId !== null && categoryIds.has(category.parentId)
        ? category.parentId
        : null,
  }))

  // Break malformed cycles by promoting the category being inspected to root.
  for (let index = 0; index < normalizedCategories.length; index++) {
    const category = normalizedCategories[index]
    const ancestors = new Set<string>([category.id])
    let parentId = category.parentId
    while (parentId !== null) {
      if (ancestors.has(parentId)) {
        normalizedCategories[index] = { ...category, parentId: null }
        break
      }

      ancestors.add(parentId)
      parentId =
        normalizedCategories.find(c => c.id === parentId)?.parentId ?? null
    }
  }

  const repositoryCategoryLookup: Record<number, string> = {}
  const rawLookup = raw.repositoryCategoryLookup
  if (rawLookup !== null && typeof rawLookup === 'object') {
    for (const [repositoryId, categoryId] of Object.entries(rawLookup)) {
      const numericRepositoryId = Number(repositoryId)
      if (
        Number.isInteger(numericRepositoryId) &&
        numericRepositoryId > 0 &&
        typeof categoryId === 'string' &&
        categoryIds.has(categoryId)
      ) {
        repositoryCategoryLookup[numericRepositoryId] = categoryId
      }
    }
  }

  return { categories: normalizedCategories, repositoryCategoryLookup }
}

export function createRepositoryCategory(
  settings: IRepositoryCategorySettings,
  name: string,
  parentId: string | null
): IRepositoryCategorySettings {
  const category: IRepositoryCategory = {
    id: uuid(),
    name: name.trim(),
    parentId:
      parentId !== null && settings.categories.some(c => c.id === parentId)
        ? parentId
        : null,
  }

  return { ...settings, categories: [...settings.categories, category] }
}

export function renameRepositoryCategory(
  settings: IRepositoryCategorySettings,
  categoryId: string,
  name: string
): IRepositoryCategorySettings {
  const trimmedName = name.trim()
  if (trimmedName.length === 0) {
    return settings
  }

  return {
    ...settings,
    categories: settings.categories.map(category =>
      category.id === categoryId ? { ...category, name: trimmedName } : category
    ),
  }
}

export function moveRepositoryCategory(
  settings: IRepositoryCategorySettings,
  categoryId: string,
  parentId: string | null
): IRepositoryCategorySettings {
  const category = settings.categories.find(c => c.id === categoryId)
  if (
    category === undefined ||
    category.parentId === parentId ||
    (parentId !== null &&
      (!settings.categories.some(c => c.id === parentId) ||
        parentId === categoryId ||
        isRepositoryCategoryDescendant(settings, categoryId, parentId)))
  ) {
    return settings
  }

  return {
    ...settings,
    categories: settings.categories.map(c =>
      c.id === categoryId ? { ...c, parentId } : c
    ),
  }
}

export function deleteRepositoryCategory(
  settings: IRepositoryCategorySettings,
  categoryId: string
): IRepositoryCategorySettings {
  const category = settings.categories.find(c => c.id === categoryId)
  if (category === undefined) {
    return settings
  }

  const categories = settings.categories
    .filter(c => c.id !== categoryId)
    .map(c =>
      c.parentId === categoryId ? { ...c, parentId: category.parentId } : c
    )

  const repositoryCategoryLookup: Record<number, string> = {}
  for (const [repositoryId, assignedCategoryId] of Object.entries(
    settings.repositoryCategoryLookup
  )) {
    if (assignedCategoryId === categoryId) {
      if (category.parentId !== null) {
        repositoryCategoryLookup[Number(repositoryId)] = category.parentId
      }
    } else {
      repositoryCategoryLookup[Number(repositoryId)] = assignedCategoryId
    }
  }

  return { categories, repositoryCategoryLookup }
}

export function assignRepositoryToCategory(
  settings: IRepositoryCategorySettings,
  repositoryId: number,
  categoryId: string | null
): IRepositoryCategorySettings {
  if (
    categoryId !== null &&
    !settings.categories.some(category => category.id === categoryId)
  ) {
    return settings
  }

  const repositoryCategoryLookup = { ...settings.repositoryCategoryLookup }
  if (categoryId === null) {
    delete repositoryCategoryLookup[repositoryId]
  } else {
    repositoryCategoryLookup[repositoryId] = categoryId
  }

  return { ...settings, repositoryCategoryLookup }
}

export function getRepositoryCategoryPath(
  settings: IRepositoryCategorySettings,
  categoryId: string
): ReadonlyArray<IRepositoryCategory> {
  const path = new Array<IRepositoryCategory>()
  const visited = new Set<string>()
  let category = settings.categories.find(c => c.id === categoryId)
  while (category !== undefined && !visited.has(category.id)) {
    path.unshift(category)
    visited.add(category.id)
    category =
      category.parentId === null
        ? undefined
        : settings.categories.find(c => c.id === category?.parentId)
  }
  return path
}

export function getRepositoryCategoryLabel(
  settings: IRepositoryCategorySettings,
  categoryId: string
): string {
  return getRepositoryCategoryPath(settings, categoryId)
    .map(category => category.name)
    .join(' / ')
}

export function isRepositoryCategoryDescendant(
  settings: IRepositoryCategorySettings,
  categoryId: string,
  possibleDescendantId: string
): boolean {
  let current = settings.categories.find(c => c.id === possibleDescendantId)
  while (current !== undefined && current.parentId !== null) {
    if (current.parentId === categoryId) {
      return true
    }
    current = settings.categories.find(c => c.id === current?.parentId)
  }
  return false
}
