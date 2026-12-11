import {
  groupRepositories,
  KnownRepositoryGroup,
} from '../../src/ui/repositories-list/group-repositories'
import { Repository, ILocalRepositoryState } from '../../src/models/repository'
import { CloningRepository } from '../../src/models/cloning-repository'
import { gitHubRepoFixture } from '../helpers/github-repo-builder'

describe('repository list grouping', () => {
  const repositories: Array<Repository | CloningRepository> = [
    new Repository('repo1', 1, null, false),
    new Repository(
      'repo2',
      2,
      gitHubRepoFixture({ owner: 'me', name: 'my-repo2' }),
      false
    ),
    new Repository(
      'repo3',
      3,
      gitHubRepoFixture({
        owner: '',
        name: 'my-repo3',
        endpoint: 'github.big-corp.com',
      }),
      false
    ),
  ]

  const cache = new Map<number, ILocalRepositoryState>()

  it('places unassigned repositories in Uncategorized', () => {
    const grouped = groupRepositories(repositories, cache)
    expect(grouped).toHaveLength(1)
    expect(grouped[0].identifier).toBe(KnownRepositoryGroup.NonGitHub)
    expect(grouped[0].items.map(item => item.repository.path)).toEqual([
      'repo2',
      'repo3',
      'repo1',
    ])
  })

  it('sorts repositories alphabetically within each group', () => {
    const repoA = new Repository('a', 1, null, false)
    const repoB = new Repository(
      'b',
      2,
      gitHubRepoFixture({ owner: 'me', name: 'b' }),
      false
    )
    const repoC = new Repository('c', 2, null, false)
    const repoD = new Repository(
      'd',
      2,
      gitHubRepoFixture({ owner: 'me', name: 'd' }),
      false
    )
    const repoZ = new Repository('z', 3, null, false)

    const grouped = groupRepositories(
      [repoC, repoB, repoZ, repoD, repoA],
      cache
    )
    expect(grouped).toHaveLength(1)
    expect(grouped[0].identifier).toBe(KnownRepositoryGroup.NonGitHub)
    expect(grouped[0].items.map(item => item.repository.path)).toEqual([
      'a',
      'b',
      'c',
      'd',
      'z',
    ])
  })

  it('disambiguates duplicate names inside a custom group', () => {
    const repoA = new Repository(
      'repo',
      1,
      gitHubRepoFixture({ owner: 'user1', name: 'repo' }),
      false
    )
    const repoB = new Repository(
      'repo',
      2,
      gitHubRepoFixture({ owner: 'user2', name: 'repo' }),
      false
    )
    const repoC = new Repository(
      'enterprise-repo',
      3,
      gitHubRepoFixture({
        owner: 'business',
        name: 'enterprise-repo',
        endpoint: '',
      }),
      false
    )
    const repoD = new Repository(
      'enterprise-repo',
      3,
      gitHubRepoFixture({
        owner: 'silliness',
        name: 'enterprise-repo',
        endpoint: '',
      }),
      false
    )

    const grouped = groupRepositories([repoA, repoB, repoC, repoD], cache)
    expect(grouped).toHaveLength(1)
    expect(grouped[0].identifier).toBe(KnownRepositoryGroup.NonGitHub)
    expect(grouped[0].items).toHaveLength(4)
    expect(grouped[0].items.map(item => item.text[0]).sort()).toEqual([
      'enterprise-repo',
      'enterprise-repo',
      'repo',
      'repo',
    ])
    expect(grouped[0].items.every(item => item.needsDisambiguation)).toBe(true)
  })
})
