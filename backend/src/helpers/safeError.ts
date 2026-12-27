/**
 * An error whose message is made of Tower's own words, so that it can be
 * logged, recorded and answered. Never put in it the message of another
 * error, or an answer of another system: both can repeat values of variables.
 */
export class SafeError extends Error {}
