const GITHUB_REPO =
  /^https:\/\/github\.com\/([a-z\d](?:[a-z\d-]{0,38}))\/([\w.-]{1,100}?)(?:\.git)?\/?$/i;

/** Returns the canonical clone URL, or null when the input is not a GitHub repository URL. */
export function normalizeGithubUrl(input: string): string | null {
  const match = GITHUB_REPO.exec(input.trim());
  const [, owner, repo] = match ?? [];
  if (!owner || !repo || repo === '.' || repo === '..') return null;
  return `https://github.com/${owner}/${repo}.git`;
}
