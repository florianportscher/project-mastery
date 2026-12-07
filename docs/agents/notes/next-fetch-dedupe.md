# Next shares identical Supabase reads within a render

Supabase queries are GET `fetch` calls, and Next dedupes identical GETs during one server render, layout and page together. A layout that reads a row before the page creates it hands the page the same empty answer: the Brief page failed with "it does not exist" when the layout's intake read and the page's read used the same select. Give a read that runs before the row exists its own select (`loadFields` vs `loadBrief`), or read after the write in a different request.
