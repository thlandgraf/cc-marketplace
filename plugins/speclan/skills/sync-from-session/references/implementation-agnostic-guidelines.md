# WHAT, not HOW: Writing Guidelines

Specs describe WHAT a user of the product can observe, not HOW it is built inside. For a technical product the users may be developers, so its outward interfaces are WHAT and belong in the spec. The rule in full: `speclan-format` → `references/spec-rules.md` → WHAT, not HOW.

## Keep Out (internals)

- Source file paths, directory names in the code, code locations
- Class, function and variable names; code fragments or pseudocode
- Modules, internal components and how they call each other
- Libraries and frameworks used internally (e.g. "Redis cache", "repository pattern with PostgreSQL")
- Algorithms, internal data structures, database tables and columns
- Design patterns and internal architecture (e.g. "MVC", "event bus", "singleton")
- Caching strategies, internal performance techniques

Notes about these that come up while writing belong in the code, the project documentation or an artifact.

## Keep In

- User-facing capabilities, behaviour and expected outcomes
- Business value and purpose
- **Outward interfaces** a user (or developer-user) touches: commands and flags, public APIs and endpoints, file formats a user reads or writes, configuration files and their keys, limits, error messages
- Non-functional requirements as **observable outcomes** ("search answers within 500 ms", "paths stay under 260 characters"), not as the technique that achieves them
- **Constraints:** a platform, technology or architectural boundary the project prescribes (e.g. "runs on Node.js 20 or later", "works offline", "authenticates through the company SSO") is a framework condition. State it as a requirement of its own, not as a detail inside a functional spec.
- User stories and `## Acceptance Criteria`

## Examples

**WRONG:** "JWT-based authentication with refresh tokens stored in Redis"
**RIGHT:** "Secure login that keeps users signed in across sessions"

**WRONG:** "Validates CSV format using the FileValidator class in src/validators/"
**RIGHT:** "Validates uploaded CSV files against the documented column format before processing, and names the first invalid row"

**WRONG:** "Uses event-driven architecture with message queues for async processing"
**RIGHT:** "Processes large imports without blocking the user interface"

**RIGHT (outward interface):** "`pets export --format json` writes all pet records as one JSON document to stdout; an unknown `--format` value exits with code 2 and lists the valid values"

**RIGHT (constraint, own requirement):** "The extension runs in VS Code 1.90 or later"
