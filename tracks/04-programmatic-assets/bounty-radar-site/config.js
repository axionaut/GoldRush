/**
 * Bounty Radar — Central Configuration
 * Replace placeholder payment links and endpoints before production launch.
 */
window.BOUNTY_RADAR_CONFIG = {
  SITE_NAME: "Bounty Radar",
  SITE_TAGLINE: "Live Crypto, Lightning & Open-Source Bounties + $235k+ Hackathons",
  SITE_URL: "https://axionaut.github.io/GoldRush/tracks/04-programmatic-assets/bounty-radar-site/",
  DATA_URL: "data/bounties.json",

  // Featured Sponsor Slot Pricing & Zero-KYC Checkout Links
  SPONSOR_PRICE_SATS: 250000,
  SPONSOR_PRICE_BTC: "0.0025",
  SPONSOR_PRICE_USD: 250,
  SPONSOR_LIGHTNING_URL: "https://btcpay.example.com/REPLACE_WITH_YOUR_NON_KYC_LINK",
  SPONSOR_LIGHTNING_ADDRESS: "lno1zrxq8pjw7qjlm68mtp7e3yvxee4y5xrgjhhyf2fxhlphpckrvevh50u0qv5shx5d3d3y9849m62knuypy4sq80n8e7w074s20g3rmgttfnjj7qsz85qwcaffqp9t4u7gze987e6sfqz9v8pv9x5dfce0fulvej2jr6nsqvmtx0leqpkv8507ptckzxgucpeulajeahj27pgw2aj3q6d4swp9wu3jh2gvg6lwhjw9vq4z0ldlut9eqk5wqfpdh3awg3ff3jqlwjj9eudm2e20vkwgz0hdx2u2x72u8jtfg64g6qqs87m38wz5nw8wtqneepevtwzasv",
  SPONSOR_BTC_ADDRESS: "bc1p2hkknjuqwuckwqv5qlm5k3zws5qy57fa3evued7nsvx2jxtfxuvqtldqew",
  SPONSOR_EMAIL: "sponsors@example.com",

  // Active Featured Sponsor Card (swap when slot is booked)
  FEATURED_SPONSOR: {
    active: false,
    badge: "Featured Sponsor Slot",
    title: "Reach shipping developers — 250,000 sats/wk (Zero-KYC)",
    description:
      "Pin your dev tool, protocol bounty, or hackathon to the top of Bounty Radar. High-intent engineers actively solving paid issues and shipping PRs.",
    ctaLabel: "Book via Lightning / BTCPay (250k sats)",
    secondaryCtaLabel: "Book On-Chain BTC (0.0025 BTC)",
    targetUrl: "",
  },

  // Daily Bounty Digest Signup
  // Optional: point DIGEST_ENDPOINT to a Formspree / Buttondown / Cloudflare Worker URL.
  // Leave blank to use the zero-cost mailto fallback.
  DIGEST_ENDPOINT: "",
  DIGEST_FALLBACK_EMAIL: "digest@example.com",

  // Direct Payout & Hackathon Platforms (Zero-KYC / No-ID prioritized)
  PLATFORMS: [
    {
      name: "Lightning Bounties",
      url: "https://lightningbounties.com",
      rail: "Zero-KYC · Instant BTC (LN)",
      description: "Pick a GitHub issue backed by pooled sats and claim instant Lightning payout on merge.",
    },
    {
      name: "Stacker News Bounties",
      url: "https://stacker.news",
      rail: "Zero-KYC · Bitcoin Lightning",
      description: "Earn direct Lightning sats for technical builds, research, and open-source tasks.",
    },
    {
      name: "Direct Crypto GitHub Bounties",
      url: "https://github.com/search?q=label%3Abounty+BTC+OR+USDC&type=issues",
      rail: "Zero-KYC · Direct Wallet",
      description: "Issues funded directly by maintainers paying to your self-custodial BTC/USDC address.",
    },
    {
      name: "Superteam Earn",
      url: "https://earn.superteam.fun",
      rail: "USDC / SOL (Check per sponsor)",
      description: "Bounties and grants across Solana & AI. Filter for direct wallet-paid listings.",
    },
    {
      name: "Algora / Opire (Discovery)",
      url: "https://algora.io",
      rail: "Mixed (May require KYC)",
      description: "High-volume GitHub bounty feeds; check if maintainer supports direct crypto/LN payout.",
    },
    {
      name: "Devpost",
      url: "https://devpost.com",
      rail: "Hackathon Grants",
      description: "Global AI & developer hackathons ($10k–$120k+ pools). Review prize payout terms first.",
    },
  ],
};
