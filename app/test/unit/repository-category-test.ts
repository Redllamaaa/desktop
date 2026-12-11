import {
  assignRepositoryToCategory,
  createRepositoryCategory,
  deleteRepositoryCategory,
  EmptyRepositoryCategorySettings,
  getRepositoryCategoryPath,
  IRepositoryCategorySettings,
  moveRepositoryCategory,
  parseRepositoryCategorySettings,
} from '../../src/models/repository-category'

function threeLevels() {
  const add = (
    settings: IRepositoryCategorySettings,
    name: string,
    parentId: string | null
  ) => {
    const next = createRepositoryCategory(settings, name, parentId)
    return {
      settings: next,
      category: next.categories[next.categories.length - 1],
    }
  }
  const a = add(EmptyRepositoryCategorySettings, 'A', null)
  const b = add(a.settings, 'B', a.category.id)
  const c = add(b.settings, 'C', b.category.id)
  return { a: a.category, b: b.category, c: c.category, settings: c.settings }
}

describe('repository categories', () => {
  it('loads corrupt data as an empty valid tree', () => {
    expect(parseRepositoryCategorySettings('nope')).toEqual(
      EmptyRepositoryCategorySettings
    )
    expect(parseRepositoryCategorySettings({ categories: 5 })).toEqual(
      EmptyRepositoryCategorySettings
    )
  })

  it('drops dangling parents, assignments and cycles', () => {
    const s = parseRepositoryCategorySettings({
      categories: [
        { id: 'x', name: 'X', parentId: 'y' },
        { id: 'y', name: 'Y', parentId: 'x' },
        { id: 'z', name: 'Z', parentId: 'missing' },
      ],
      repositoryCategoryLookup: { 1: 'z', 2: 'gone', abc: 'z' },
    })
    expect(s.categories.find(c => c.id === 'z')?.parentId).toBeNull()
    expect(s.categories.some(c => c.parentId === null)).toBe(true)
    expect(s.repositoryCategoryLookup).toEqual({ 1: 'z' })
  })

  it('builds paths for three levels', () => {
    const { settings, c } = threeLevels()
    expect(getRepositoryCategoryPath(settings, c.id).map(x => x.name)).toEqual([
      'A',
      'B',
      'C',
    ])
  })

  it('rejects moving a category into its own descendants', () => {
    const { settings, a, b, c } = threeLevels()
    expect(moveRepositoryCategory(settings, a.id, b.id)).toBe(settings)
    expect(moveRepositoryCategory(settings, a.id, c.id)).toBe(settings)
    expect(moveRepositoryCategory(settings, a.id, a.id)).toBe(settings)
  })

  it('promotes children and repositories when deleting a parent', () => {
    const { settings, a, b, c } = threeLevels()
    const assigned = assignRepositoryToCategory(settings, 7, b.id)
    const result = deleteRepositoryCategory(assigned, b.id)
    expect(result.categories.find(x => x.id === c.id)?.parentId).toBe(a.id)
    expect(result.repositoryCategoryLookup[7]).toBe(a.id)

    const root = deleteRepositoryCategory(result, a.id)
    expect(root.repositoryCategoryLookup[7]).toBeUndefined()
  })
})
