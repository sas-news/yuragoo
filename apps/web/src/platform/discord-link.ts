// Public Discord links shared by the site CTAs. The application id is not a
// secret (it ships in the Activity URL), so it can live in the client bundle;
// VITE_DISCORD_CLIENT_ID wins when the build provides one.
const APP_ID = import.meta.env.VITE_DISCORD_CLIENT_ID ?? "1553394215029968926";

// The App Directory product page: shows the listing, "Add App" and the
// support server. This is the route the site should send Discord users to —
// the Activity itself launches from a voice channel after installing.
export const DISCORD_DIRECTORY_URL = `https://discord.com/application-directory/${APP_ID}`;
