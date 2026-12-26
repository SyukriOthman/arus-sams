let nextId = 0;

/**
 * A new channel name for every subscription. supabase.channel() returns the existing channel when the
 * name is already open, and adding a listener to it then crashes. That happened when two mounted
 * screens showed the same board, and can happen when a screen reopens while its old channel is closing.
 */
export const uniqueChannelName = (name: string) => `${name}-${++nextId}`;
