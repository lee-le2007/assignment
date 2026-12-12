# Brief (as received)

Build a web application using TypeScript and Next.js and/or React that lets a user:

1. Upload a spreadsheet (.xlsx and .csv at minimum) listing computer assets: laptops, desktops, servers, and whatever else turns up.
2. Automatically extract the key information for each asset, whatever the layout of the file.
3. Review the results in a clean, structured view.

There is no predefined format. Column names, column order, header position, number of sheets and how data is
written will all vary from file to file.

Extract, whenever available: asset type, manufacturer, model, serial number, CPU, RAM, storage, screen size.
Anything else useful is a bonus.

Ideas (none required): smart column detection, confidence scores, a "fix the mapping" screen, parsing combined
fields, normalising messy values, spotting non-computer rows, duplicate detection / data-quality warnings /
fleet summary, export to clean CSV/JSON. "One idea done thoughtfully beats ten done halfway."

Time: about 2–3 hours. AI tools allowed; explain in the README where and how they were used.

Judged on: handling unseen formats · code quality, structure and TypeScript usage · UX, especially when things
go wrong · clarity of reasoning in the README and presentation.

Deliverable: Git repository link by Monday 14 December; demo + walkthrough of technical decisions in the interview.
