/** The follow-ups a campaign can add, sent in the same thread when there is no reply. */
export const FOLLOW_UPS = [
  { delayDays: 3, body: "{greeting},\n\nJust bringing this back to the top of your inbox in case it got buried. Would a short call this week be useful?\n\nBest regards," },
  { delayDays: 5, body: "{greeting},\n\nI don't want to keep filling your inbox, so this is my last note. If {offer_line} is ever on your list, just reply to this email and I will get back to you the same day.\n\nBest regards," },
];

/** The first email a new sequence starts from: generic enough to send as-is, specific enough to read as one person writing to another. Edit it before using it. */
export const DEFAULT_FIRST =
  "{greeting},\n\nWe help businesses like {company} with their IT, security and networking needs. Would a short call this week be useful to see if it fits?\n\nBest regards,";
