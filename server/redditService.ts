/**
 * Reddit gateway.
 *
 * The Devvit adapter is the only place that touches the Reddit API client. Every
 * call is best-effort: flair can be disabled per subreddit, comments can be
 * rate-limited, Snoovatars may not exist. Failures degrade to a typed result so
 * the game loop always completes.
 */

import type { FlairTier } from '@shared/types';

export interface ViewerIdentity {
  readonly userId: string;
  readonly username: string;
  readonly snoovatarUrl: string | null;
  readonly postId: string | null;
  readonly subredditName: string;
  readonly isLocal: boolean;
}

export interface FlairOutcome {
  readonly applied: boolean;
  readonly reason: string;
}

export interface CommentOutcome {
  readonly posted: boolean;
  readonly commentId: string | null;
  readonly permalink: string | null;
  readonly reason: string;
}

export interface PostOutcome {
  readonly posted: boolean;
  readonly postId: string | null;
  readonly url: string | null;
  readonly reason: string;
}

export interface RedditGateway {
  identity(): Promise<ViewerIdentity>;
  snoovatar(username: string): Promise<string | null>;
  setUserFlair(identity: ViewerIdentity, tier: FlairTier): Promise<FlairOutcome>;
  submitComment(identity: ViewerIdentity, text: string): Promise<CommentOutcome>;
  createVaultPost(identity: ViewerIdentity, title: string): Promise<PostOutcome>;
}

export const DEFAULT_SNOOVATAR = 'https://www.redditstatic.com/avatars/defaults/v2/avatar_default_1.png';

export function defaultSnoovatarFor(seed: string): string {
  let sum = 0;
  for (let i = 0; i < seed.length; i += 1) sum += seed.charCodeAt(i);
  const variant = (sum % 8) + 1;
  return `https://www.redditstatic.com/avatars/defaults/v2/avatar_default_${variant}.png`;
}

/* -------------------------------------------------------------------------- */
/* Devvit adapter                                                              */
/* -------------------------------------------------------------------------- */

export interface DevvitContextLike {
  readonly userId?: string | null;
  readonly username?: string | null;
  readonly postId?: string | null;
  readonly subredditName?: string | null;
  readonly subredditId?: string | null;
}

/**
 * Must match a `post.entrypoints` key in devvit.json (`"default"`). The Devvit
 * API defaults to it, but passing it explicitly keeps the post bound to the
 * interactive web view instead of failing at render time.
 */
export const POST_ENTRYPOINT = 'default';

export interface DevvitRedditLike {
  getCurrentUsername(): Promise<string | undefined>;
  getSnoovatarUrl(username: string): Promise<string | undefined>;
  setUserFlair(options: {
    subredditName: string;
    username: string;
    text: string;
    backgroundColor?: string;
    textColor?: 'dark' | 'light';
  }): Promise<void>;
  submitComment(options: { id: string; text: string }): Promise<{ id?: string; permalink?: string }>;
  submitCustomPost(options: {
    title: string;
    subredditName: string;
    entry?: string;
    userGeneratedContent?: { text?: string };
  }): Promise<{ id?: string; url?: string; permalink?: string }>;
}

export function createDevvitGateway(
  reddit: DevvitRedditLike,
  context: DevvitContextLike,
  fallbackSubreddit = 'gamesonreddit',
): RedditGateway {
  const subredditName = context.subredditName ?? fallbackSubreddit;

  const readIdentity = async (): Promise<ViewerIdentity> => {
    let username = context.username ?? null;
    if (!username) {
      try {
        username = (await reddit.getCurrentUsername()) ?? null;
      } catch {
        username = null;
      }
    }
    const safeUsername = username ?? 'anonymous_redditor';
    let snoovatarUrl: string | null = null;
    if (username) {
      try {
        snoovatarUrl = (await reddit.getSnoovatarUrl(username)) ?? null;
      } catch {
        snoovatarUrl = null;
      }
    }
    return {
      userId: context.userId ?? `reddit:${safeUsername}`,
      username: safeUsername,
      snoovatarUrl,
      postId: context.postId ?? null,
      subredditName,
      isLocal: false,
    };
  };

  return {
    identity: readIdentity,
    async snoovatar(username) {
      try {
        return (await reddit.getSnoovatarUrl(username)) ?? null;
      } catch {
        return null;
      }
    },
    async setUserFlair(identity, tier) {
      try {
        await reddit.setUserFlair({
          subredditName,
          username: identity.username,
          text: tier.text,
          backgroundColor: tier.backgroundColor,
          textColor: tier.textColor,
        });
        return { applied: true, reason: 'Flair equipped.' };
      } catch (error) {
        const message = error instanceof Error ? error.message : 'unknown error';
        return { applied: false, reason: `Flair unavailable in this subreddit: ${message}` };
      }
    },
    async submitComment(identity, text) {
      if (!identity.postId) {
        return {
          posted: false,
          commentId: null,
          permalink: null,
          reason: 'No post context — here is your card to paste.',
        };
      }
      try {
        const comment = await reddit.submitComment({ id: identity.postId, text });
        return {
          posted: true,
          commentId: comment.id ?? null,
          permalink: comment.permalink ?? null,
          reason: 'Posted to the vault thread.',
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : 'unknown error';
        return {
          posted: false,
          commentId: null,
          permalink: null,
          reason: `Comment blocked by Reddit: ${message}`,
        };
      }
    },
    async createVaultPost(identity, title) {
      try {
        const post = await reddit.submitCustomPost({
          title,
          subredditName: identity.subredditName || subredditName,
          entry: POST_ENTRYPOINT,
        });
        if (!post.id) {
          return {
            posted: false,
            postId: null,
            url: post.url ?? null,
            reason: 'Reddit accepted the request but returned no post id.',
          };
        }
        return {
          posted: true,
          postId: post.id,
          url: post.url ?? null,
          reason: 'Vault post created.',
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : 'unknown error';
        return { posted: false, postId: null, url: null, reason: `Post failed: ${message}` };
      }
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Local adapter                                                               */
/* -------------------------------------------------------------------------- */

export interface LocalGatewayOptions {
  readonly userId?: string;
  readonly username?: string;
  readonly subredditName?: string;
}

/**
 * Local/standalone mode. Simulates the post + flair loop so the whole product is
 * demoable with `npm start` and in the automated test suite.
 */
export class LocalRedditGateway implements RedditGateway {
  private readonly options: Required<LocalGatewayOptions>;
  /** In-memory record of "posted" comments for the local preview surface. */
  private readonly comments: { id: string; text: string }[] = [];

  constructor(options: LocalGatewayOptions = {}) {
    this.options = {
      userId: options.userId ?? 'local:vault_architect',
      username: options.username ?? 'vault_architect',
      subredditName: options.subredditName ?? 'threadlock_dev',
    };
  }

  async identity(): Promise<ViewerIdentity> {
    return {
      userId: this.options.userId,
      username: this.options.username,
      snoovatarUrl: defaultSnoovatarFor(this.options.username),
      postId: 't3_local_preview',
      subredditName: this.options.subredditName,
      isLocal: true,
    };
  }

  async snoovatar(username: string): Promise<string | null> {
    return defaultSnoovatarFor(username);
  }

  async setUserFlair(_identity: ViewerIdentity, tier: FlairTier): Promise<FlairOutcome> {
    return { applied: true, reason: `Local preview: ${tier.text} equipped.` };
  }

  async submitComment(identity: ViewerIdentity, text: string): Promise<CommentOutcome> {
    const id = `t1_local_${this.comments.length + 1}`;
    this.comments.push({ id, text });
    return {
      posted: true,
      commentId: id,
      permalink: `https://reddit.com/r/${identity.subredditName}/comments/local_preview/-/${id}`,
      reason: 'Local preview: comment staged, not sent to Reddit.',
    };
  }

  async createVaultPost(identity: ViewerIdentity, title: string): Promise<PostOutcome> {
    return {
      posted: true,
      postId: 't3_local_preview',
      url: `https://reddit.com/r/${identity.subredditName}/comments/local_preview`,
      reason: `Local preview: "${title}" post staged.`,
    };
  }


  /** Local preview surface for the share loop. */
  previewComments(): readonly { id: string; text: string }[] {
    return this.comments;
  }
}
