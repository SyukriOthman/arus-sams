/** The message a staff function sent back. supabase-js only gives a general one. */
export async function functionErrorMessage(error) {
  try {
    const { error: detail } = await error.context.json();
    return detail?.message || (typeof detail === "string" && detail) || error.message;
  } catch {
    return error.message;
  }
}
