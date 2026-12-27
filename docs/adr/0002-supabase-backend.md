# Supabase as the backend platform

**Context.** The app needs Postgres, authentication and file storage for several PDFs per user. Running separate services for each adds accounts, configuration and failure modes for a small team.

**Decision.** Use Supabase for Postgres, Auth and Storage.

**Consequences.** One platform, one local emulator, one permission model for rows and files. The free plan has 1 GB of file storage, a 50 MB upload limit, and pauses projects after 7 days without activity, so production needs a scheduled keep-alive (`keep-alive.yml` asks `/api/health`) and real usage needs the Pro plan. Vector search is available as an extension; it was removed in December 2026 because word search came first in the new design.
