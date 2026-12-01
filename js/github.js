/**
 * Thin wrapper around the GitHub Contents API.
 *
 * The token is only ever sent in the Authorization header to API_BASE.
 * It is never put in a URL, never logged, and never included in error messages.
 */

import { API_BASE, REPO_OWNER, REPO_NAME, REPO_BRANCH } from './config.js';

export class GitHubError extends Error {
  constructor(message, status = 0, details = null) {
    super(message);
    this.name = 'GitHubError';
    this.status = status;
    this.details = details;
  }
}

function contentsUrl(path) {
  const encoded = String(path)
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `${API_BASE}/repos/${REPO_OWNER}/${REPO_NAME}/contents/${encoded}`;
}

function describeStatus(status, data) {
  const detail = data && typeof data.message === 'string' ? ` (${data.message})` : '';
  switch (status) {
    case 401:
      return 'Token is invalid or expired.';
    case 403:
      return `GitHub refused the request. This token needs Contents: Read and write permission for ${REPO_OWNER}/${REPO_NAME}.${detail}`;
    case 404:
      return `GitHub could not find that file or repository. Check that the token can access ${REPO_OWNER}/${REPO_NAME}.${detail}`;
    case 409:
      return 'The file changed on GitHub while you were editing. Retrying.';
    case 422:
      return 'GitHub rejected the update because the file changed. Retrying.';
    default:
      return `GitHub returned HTTP ${status}.${detail}`;
  }
}

async function request(url, token, options = {}) {
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };

  const init = { method: options.method || 'GET', headers };
  if (options.body) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }

  let response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    throw new GitHubError('Could not reach GitHub. Check your connection and try again.', 0, error);
  }

  let data = null;
  try {
    data = await response.json();
  } catch (error) {
    data = null;
  }

  if (!response.ok) {
    throw new GitHubError(describeStatus(response.status, data), response.status, data);
  }

  return data;
}

/** Confirm the token can see the repository. */
export async function verifyAccess(token) {
  try {
    return await request(`${API_BASE}/repos/${REPO_OWNER}/${REPO_NAME}`, token);
  } catch (error) {
    if (error instanceof GitHubError) {
      if (error.status === 401) throw new GitHubError('Token is invalid or expired.', 401);
      if (error.status === 404) {
        throw new GitHubError(`This token does not have access to the ${REPO_NAME} repo.`, 404);
      }
      if (error.status === 403) {
        throw new GitHubError('GitHub blocked this token. Check its permissions and any organisation restrictions.', 403);
      }
    }
    throw error;
  }
}

export function encodeBase64(text) {
  const bytes = new TextEncoder().encode(String(text));
  const chunkSize = 0x8000;
  let binary = '';
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary);
}

export function decodeBase64(base64) {
  const clean = String(base64 || '').replace(/\s/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new TextDecoder().decode(bytes);
}

export async function getFile(path, token) {
  const data = await request(`${contentsUrl(path)}?ref=${encodeURIComponent(REPO_BRANCH)}`, token);
  if (Array.isArray(data)) {
    throw new GitHubError(`${path} is a directory, not a file.`, 400);
  }
  return {
    path,
    sha: data.sha,
    base64: data.content ? String(data.content).replace(/\s/g, '') : '',
    text: data.content ? decodeBase64(data.content) : null,
    size: data.size,
  };
}

export async function getFileSha(path, token) {
  const file = await getFile(path, token);
  return file.sha;
}

export async function putFile({ path, text, base64, message, sha, token }) {
  const content = base64 !== undefined ? base64 : encodeBase64(text);
  const body = { message, content, branch: REPO_BRANCH };
  if (sha) body.sha = sha;
  return request(contentsUrl(path), token, { method: 'PUT', body });
}

export async function deleteFile({ path, sha, message, token }) {
  return request(contentsUrl(path), token, {
    method: 'DELETE',
    body: { message, sha, branch: REPO_BRANCH },
  });
}
