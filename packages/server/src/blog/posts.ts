// The Aegis blog: a handful of short explanatory posts served at /blog.
// Posts are plain data rendered by views/blog-post.ejs, which escapes every
// string, so nothing here is treated as markup.

export type BlogBlock =
  | { type: 'p'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'steps'; items: string[] }
  | { type: 'note'; text: string };

export interface BlogSection {
  heading: string;
  blocks: BlogBlock[];
}

export interface BlogPost {
  slug: string;
  title: string;
  summary: string;
  // ISO date (YYYY-MM-DD).
  published: string;
  // Call to action shown under the post.
  action?: { label: string; href: string };
  sections: BlogSection[];
}

// Linked from the dashboard notice shown to accounts that predate the
// post-quantum rollout.
export const PQ_UPGRADE_POST_SLUG = 'upgrade-your-account-to-post-quantum';
// Linked from the registration page.
export const PQ_DEFAULT_POST_SLUG = 'post-quantum-by-default';

const posts: BlogPost[] = [
  {
    slug: PQ_UPGRADE_POST_SLUG,
    title: 'Upgrade your account to post-quantum protection',
    summary:
      'Accounts created before the post-quantum rollout should change their password once. Why, what it does, and how to do it in a minute.',
    published: '2026-12-06',
    action: { label: 'Change your password', href: '/panel/security' },
    sections: [
      {
        heading: 'The short version',
        blocks: [
          {
            type: 'p',
            text:
              'Aegis now uses post-quantum cryptography. If your account was created before that change, your Security page shows a notice asking you to change your password. Doing so replaces every credential that dates from the earlier, RSA-only period. It takes about a minute and you only need to do it once.',
          },
        ],
      },
      {
        heading: 'Why this matters',
        blocks: [
          {
            type: 'p',
            text:
              'Most of the public-key cryptography in use today, RSA and elliptic curves included, can be broken by a large enough quantum computer. No such machine exists yet, but the risk does not wait for one: an attacker can record encrypted traffic now and decrypt it once the hardware arrives. This is usually called "harvest now, decrypt later".',
          },
          {
            type: 'p',
            text:
              'Your password is the long-lived secret in that picture. Each time you signed in before the rollout, it travelled over connections whose key exchange was not quantum-resistant. If any of those were recorded, the password in them stays useful for as long as you keep using it. A new password, set now, makes the old recordings worthless.',
          },
          {
            type: 'p',
            text:
              'Before the rollout, Aegis also signed every sign-in token with RSA alone (the RS256 algorithm). RSA never encrypted your password or your profile; it is what applications used to check that a token really came from Aegis. Tokens are short-lived, but changing your password revokes the ones issued to your account anyway, along with the refresh tokens behind them.',
          },
        ],
      },
      {
        heading: 'What Aegis changed',
        blocks: [
          {
            type: 'list',
            items: [
              'Signatures: Aegis publishes an ML-DSA-65 signing key (NIST FIPS 204) next to its RSA key. Applications can have their tokens signed with it.',
              'Connections: Aegis negotiates hybrid X25519 + ML-KEM-768 key exchange (NIST FIPS 203) on the connections it makes, wherever the other side supports it.',
              'Stored data: passwords are hashed with Argon2id and stored secrets are encrypted with AES-256-GCM. These are not public-key algorithms, and at these sizes they are not known to be broken by quantum computers. That part was already in place.',
            ],
          },
        ],
      },
      {
        heading: 'What changing your password does',
        blocks: [
          {
            type: 'list',
            items: [
              'Sets a new password, hashed with Argon2id.',
              'Signs you out on every other device.',
              'Revokes the access and refresh tokens that applications hold for your account. They will ask you to sign in again.',
              'Rewrites your stored two-factor secret into the current encrypted format if it was still in an older one.',
              'Marks the account as upgraded, which removes the notice.',
            ],
          },
        ],
      },
      {
        heading: 'How to do it',
        blocks: [
          {
            type: 'steps',
            items: [
              'Sign in to Aegis and open Security.',
              'Choose Change password. Enter your current password, then a new one you have not used before.',
              'Sign in again in the applications that ask you to.',
              'Optional, if you use two-factor authentication: turn it off and on again on the same page. This gives your authenticator app a new secret and gives you new recovery codes.',
            ],
          },
          {
            type: 'note',
            text:
              'Use a browser that is up to date. Current versions of the major browsers support post-quantum key exchange, so the new password is protected on its way to Aegis.',
          },
        ],
      },
      {
        heading: 'What this does not do',
        blocks: [
          {
            type: 'p',
            text:
              'Changing your password does not change how an application verifies tokens. RS256 remains the default so that existing applications keep working, and each one moves to ML-DSA-65 when it is able to check that kind of signature. Forging a signature needs a quantum computer at the moment of the attack, so unlike recorded traffic there is nothing to harvest in advance.',
          },
        ],
      },
    ],
  },
  {
    slug: PQ_DEFAULT_POST_SLUG,
    title: 'New accounts are post-quantum by default',
    summary:
      'Every account created from now on starts with the post-quantum protections in place. What that covers, and what it does not.',
    published: '2026-12-06',
    sections: [
      {
        heading: 'Nothing to turn on',
        blocks: [
          {
            type: 'p',
            text:
              'When you create an Aegis account today, it is covered by the post-quantum protections from its first sign-in. There is no setting to find and nothing to upgrade later. This post explains what that means in practice.',
          },
        ],
      },
      {
        heading: 'The risk being addressed',
        blocks: [
          {
            type: 'p',
            text:
              'A large enough quantum computer would break RSA and elliptic-curve cryptography, which protect most of today\'s internet. None exists yet. The concern is traffic recorded today and decrypted years from now, and signatures that could one day be forged. Moving early removes both.',
          },
        ],
      },
      {
        heading: 'What protects your account',
        blocks: [
          {
            type: 'list',
            items: [
              'Your password is stored only as an Argon2id hash. Argon2id is not public-key cryptography and is not known to be weakened in any practical way by quantum computers.',
              'Stored secrets, such as a two-factor authentication secret, are encrypted with AES-256-GCM. A 256-bit key keeps a wide safety margin against quantum search.',
              'Connections Aegis makes use hybrid X25519 + ML-KEM-768 key exchange (NIST FIPS 203) wherever the other side supports it. "Hybrid" means an attacker would have to break both the classical and the post-quantum part.',
              'Aegis can sign your sign-in tokens with ML-DSA-65 (NIST FIPS 204), a signature scheme designed to withstand quantum attacks.',
            ],
          },
        ],
      },
      {
        heading: 'Why existing accounts are different',
        blocks: [
          {
            type: 'p',
            text:
              'An account created before the rollout has a password that was typed and sent in the earlier period. Its owner is asked to change the password once. A new account has no such history, which is why there is nothing for you to do.',
          },
        ],
      },
      {
        heading: 'The limits',
        blocks: [
          {
            type: 'list',
            items: [
              'The connection between your browser and Aegis is negotiated by your browser. Current versions of the major browsers support post-quantum key exchange; an old browser falls back to classical key exchange.',
              'Each application chooses how its tokens are signed. RS256 remains the default for compatibility, and applications move to ML-DSA-65 as their software supports it.',
              'Post-quantum cryptography does not replace the basics. Use a password you do not use anywhere else, and turn on two-factor authentication.',
            ],
          },
        ],
      },
    ],
  },
];

export function listBlogPosts(): BlogPost[] {
  return posts;
}

export function getBlogPost(slug: string): BlogPost | undefined {
  return posts.find((post) => post.slug === slug);
}

export function formatBlogDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}
