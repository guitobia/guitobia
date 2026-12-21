// Roda no SEU computador (não na Action): o token da Action não enxerga repositórios privados.
//   GITHUB_TOKEN=$(gh auth token) npm run work
// Conta seus commits (branch padrão) e PRs dos últimos 12 meses em todos os repos que você acessa,
// e grava profile/work.json. Repos privados entram SEM nome: só linguagem e contagem.
import { readFile, writeFile } from 'node:fs/promises';

const here = new URL('./', import.meta.url);
const { username } = JSON.parse(await readFile(new URL('config.json', here), 'utf8'));
const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.error('Defina GITHUB_TOKEN (ex.: GITHUB_TOKEN=$(gh auth token) npm run work).');
  process.exit(1);
}

const since = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);

async function gql(query, variables = {}) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-cards' },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`API do GitHub: ${res.status} ${JSON.stringify(json.errors ?? json)}`);
  return json.data;
}

const { user } = await gql('query($l:String!){ user(login:$l){ id } }', { l: username });

// Commits por repo: histórico da branch padrão filtrado pelo seu usuário.
// Lista os seus repos e os de cada organização (repos acessados via time não aparecem na primeira lista).
const REPO_FIELDS = `pageInfo { hasNextPage endCursor }
  nodes { nameWithOwner isPrivate isFork
    languages(first: 10, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name } } }
    defaultBranchRef { target { ... on Commit { history(since: $since, author: { id: $id }) { totalCount } } } } }`;
const repos = new Map();
const { viewer } = await gql('{ viewer { organizations(first: 50) { nodes { login } } } }');
const sources = [null, ...viewer.organizations.nodes.map((o) => o.login)];
let cursor = null;
for (const org of sources) {
  do {
    const d = org
      ? await gql(`query($o:String!, $c:String, $id:ID!, $since:GitTimestamp!) { organization(login: $o) {
          repositories(first: 50, after: $c) { ${REPO_FIELDS} } } }`, { o: org, c: cursor, id: user.id, since: `${since}T00:00:00Z` })
      : await gql(`query($c:String, $id:ID!, $since:GitTimestamp!) { viewer {
          repositories(first: 50, after: $c, affiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER]) { ${REPO_FIELDS} } } }`,
        { c: cursor, id: user.id, since: `${since}T00:00:00Z` });
    const page = (org ? d.organization : d.viewer).repositories;
    for (const r of page.nodes.filter((r) => !r.isFork)) {
      repos.set(r.nameWithOwner, {
        nameWithOwner: r.nameWithOwner, private: r.isPrivate, langs: r.languages.edges,
        commits: r.defaultBranchRef?.target?.history?.totalCount ?? 0, prs: 0,
      });
    }
    cursor = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (cursor);
}

// PRs por repo (a busca também enxerga os privados a que você tem acesso)
cursor = null;
do {
  const d = await gql(`query($q:String!, $c:String) { search(type: ISSUE, query: $q, first: 100, after: $c) {
    pageInfo { hasNextPage endCursor } nodes { ... on PullRequest { repository { nameWithOwner } } } } }`,
  { q: `type:pr author:${username} created:>=${since}`, c: cursor });
  for (const n of d.search.nodes) {
    const r = repos.get(n.repository?.nameWithOwner);
    if (r) r.prs++;
  }
  cursor = d.search.pageInfo.hasNextPage ? d.search.pageInfo.endCursor : null;
} while (cursor);

// Issues abertas por você, privadas incluídas (a Action só enxerga as públicas)
const { search: { issueCount: issues } } = await gql(`query($q:String!) { search(type: ISSUE, query: $q, first: 0) { issueCount } }`, { q: `type:issue author:${username}` });

const worked = [...repos.values()]
  .map((r) => ({ ...r, contributions: r.commits + r.prs }))
  // O repo do perfil fica de fora: os scripts dele não são o seu trabalho
  .filter((r) => r.contributions > 0 && r.nameWithOwner.toLowerCase() !== `${username}/${username}`.toLowerCase())
  .sort((a, b) => b.contributions - a.contributions);

// Linguagens pesadas pelo quanto VOCÊ trabalhou em cada repo, não pelo tamanho do repo
const weight = new Map();
for (const r of worked) {
  const total = r.langs.reduce((s, e) => s + e.size, 0);
  for (const e of r.langs) weight.set(e.node.name, (weight.get(e.node.name) ?? 0) + (r.contributions * e.size) / (total || 1));
}
const sum = [...weight.values()].reduce((a, b) => a + b, 0) || 1;

const out = {
  since,
  totals: { commits: worked.reduce((s, r) => s + r.commits, 0), prs: worked.reduce((s, r) => s + r.prs, 0), issues },
  repos: worked.slice(0, 6).map((r) => ({
    name: r.private ? null : r.nameWithOwner,
    private: r.private,
    language: r.langs[0]?.node.name ?? '—',
    contributions: r.contributions,
  })),
  languages: [...weight].map(([name, w]) => ({ name, share: +(w / sum).toFixed(4) })).sort((a, b) => b.share - a.share),
};
await writeFile(new URL('work.json', here), JSON.stringify(out, null, 2) + '\n');
console.log(`work.json: ${worked.length} repos com contribuições desde ${since}.`);
console.table(out.repos);
