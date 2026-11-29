import { useEffect } from 'react';
import { events } from '@forge/bridge';

/**
 * Re-reads the hand-off after the work item changes (a new comment, a reassignment).
 * Capture runs in a trigger a few seconds after the comment is saved, so it retries.
 */
export function useIssueRefresh(reload) {
  useEffect(() => {
    let timers = [];
    let sub;
    events
      .on('JIRA_ISSUE_CHANGED', () => {
        timers.forEach(clearTimeout);
        timers = [2500, 6000, 12000].map((ms) => setTimeout(reload, ms));
      })
      .then((s) => {
        sub = s;
      })
      .catch(() => {});
    return () => {
      timers.forEach(clearTimeout);
      sub?.unsubscribe?.();
    };
  }, [reload]);
}
