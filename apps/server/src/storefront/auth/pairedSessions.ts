import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

export const PAIRED_SESSION_SUBJECT = "one-time-token";
const PAIRED_SESSION_WINDOW_DAYS = 365;
/** A paired browser or device stays signed in until it has been unused for this long. */
export const PAIRED_SESSION_WINDOW = Duration.days(PAIRED_SESSION_WINDOW_DAYS);
/** A busy session writes its new expiry at most once per step. */
export const PAIRED_SESSION_RENEWAL_STEP = Duration.days(1);

/**
 * Whether the session row, not the token, holds the deadline. DPoP devices trade their short
 * token for a new one themselves, so their token keeps its own expiry.
 */
export const rowHoldsPairedDeadline = (session: {
  readonly subject: string;
  readonly method: string;
}) => session.subject === PAIRED_SESSION_SUBJECT && session.method !== "dpop-access-token";

export const pairedSessionExpiry = (now: DateTime.DateTime) =>
  DateTime.toUtc(DateTime.add(now, { milliseconds: Duration.toMillis(PAIRED_SESSION_WINDOW) }));

/**
 * Applies the window to sessions paired under the old fixed 30 days, expired ones included.
 * It counts from the last use, so running it at every start never prolongs an unused session.
 */
export const applyPairedSessionWindow = (sql: SqlClient.SqlClient) => {
  const deadline = sql`strftime('%Y-%m-%dT%H:%M:%fZ', COALESCE(last_connected_at, issued_at), ${`+${PAIRED_SESSION_WINDOW_DAYS} days`})`;
  return sql`
    UPDATE auth_sessions
    SET expires_at = ${deadline}
    WHERE subject = ${PAIRED_SESSION_SUBJECT}
      AND revoked_at IS NULL
      AND expires_at < ${deadline}
  `.pipe(
    Effect.catch((cause) =>
      Effect.logWarning("Could not apply the paired session window.").pipe(
        Effect.annotateLogs({ cause }),
      ),
    ),
    Effect.asVoid,
    Effect.withSpan("storefront.applyPairedSessionWindow"),
  );
};
