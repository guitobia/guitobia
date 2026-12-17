// Lê os dados públicos do GitHub (GraphQL) e salva em profile/data/github.json
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const here = new URL('./', import.meta.url);
const { username } = JSON.parse(await readFile(new URL('config.json', here), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('Sem GITHUB_TOKEN: pulando a busca. Os cartões vão usar dados de exemplo.');
  process.exit(0);
}

const query = `query($login: String!) {
  user(login: $login) {
    followers { totalCount }
    pullRequests { totalCount }
    issues { totalCount }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
      totalCount
      nodes { name stargazerCount languages(first: 20) { edges { size node { name color } } } }
    }
    contributionsCollection {
      totalCommitContributions
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount contributionLevel } }
      }
    }
  }
}`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-cards' },
  body: JSON.stringify({ query, variables: { login: username } }),
});
const json = await res.json();
if (!res.ok || json.errors) {
  console.error('Falha na API do GitHub:', res.status, JSON.stringify(json.errors ?? json));
  process.exit(1);
}

const u = json.data.user;
const repos = u.repositories.nodes;
const langs = new Map();
// O próprio repo do perfil fica de fora: os scripts dele não são "seu código"
for (const r of repos.filter((r) => r.name.toLowerCase() !== username.toLowerCase())) {
  for (const { size, node } of r.languages.edges) {
    const cur = langs.get(node.name) ?? { name: node.name, color: node.color, size: 0 };
    cur.size += size;
    langs.set(node.name, cur);
  }
}
const LEVEL = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
const cal = u.contributionsCollection.contributionCalendar;

const data = {
  commits: u.contributionsCollection.totalCommitContributions,
  prs: u.pullRequests.totalCount,
  issues: u.issues.totalCount,
  stars: repos.reduce((s, r) => s + r.stargazerCount, 0),
  repos: u.repositories.totalCount,
  followers: u.followers.totalCount,
  totalContributions: cal.totalContributions,
  calendar: cal.weeks.flatMap((w) =>
    w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount, level: LEVEL[d.contributionLevel] ?? 0 })),
  ),
  languages: [...langs.values()].sort((a, b) => b.size - a.size),
};

await mkdir(new URL('data/', here), { recursive: true });
await writeFile(new URL('data/github.json', here), JSON.stringify(data, null, 2));
console.log(`Dados salvos: ${data.totalContributions} contribuições, ${data.repos} repos, ${data.languages.length} linguagens.`);
