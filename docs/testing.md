# Testing (Phase 4, D1)

## Unit tests — `npm test`

Vitest, pure business rules, no database or network:
attendance %/at-risk (strictly below, EXCUSED excluded), GPA
(Mumbai 10-point), exact (subject, section) pair matching,
timetable conflicts + .ics builder, notification prefs and
college-settings resolution, late-submission logic, permission
predicates, AI cap counting. Config: `vitest.config.mts`,
tests in `tests/unit/`.

## Integration tests — `npm run test:integration`

Cross-tenant isolation against a throwaway Postgres: seeds two
colleges and proves College A contexts cannot read College B
rows (student scope/attendance/announcements/complaints, admin
users + complaint queue, student-record load, companion
context) plus role gates. Config:
`vitest.integration.config.mts`, tests in `tests/integration/`.

The suite **skips cleanly when `TEST_DATABASE_URL` is unset**.
To run it locally:

```bash
docker compose -f docker-compose.test.yml up -d
export TEST_DATABASE_URL=postgresql://test:test@localhost:55433/cc_test
DATABASE_URL=$TEST_DATABASE_URL npx prisma migrate deploy
npm run test:integration
docker compose -f docker-compose.test.yml down -v
```

Never point `TEST_DATABASE_URL` at a real database — the suite
writes seed rows.

## CI wiring (Ravindra: paste into `.github/workflows/ci.yml`)

Workflow files can't be pushed by the GitHub tool, so add these
two steps at the end of the existing `ci` job's `steps:` (after
Build) in the GitHub web UI. Unit tests need no services;
integration tests get a Postgres service container:

```yaml
      - name: Unit tests
        run: npm test

  integration:
    name: Integration tests
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:17-alpine
        env:
          POSTGRES_USER: test
          POSTGRES_PASSWORD: test
          POSTGRES_DB: cc_test
        ports:
          - 55433:5432
        options: >-
          --health-cmd "pg_isready -U test -d cc_test"
          --health-interval 5s
          --health-timeout 5s
          --health-retries 10
    env:
      TEST_DATABASE_URL: postgresql://test:test@localhost:55433/cc_test
      DATABASE_URL: postgresql://test:test@localhost:55433/cc_test
    steps:
      - name: Check out code
        uses: actions/checkout@v4

      - name: Set up Node.js 24
        uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm

      - name: Install dependencies
        run: npm ci

      - name: Generate Prisma client
        run: npx prisma generate

      - name: Migrate test database
        run: npx prisma migrate deploy

      - name: Integration tests
        run: npm run test:integration
```

The `integration:` block is a second job — paste it at the same
indentation as `ci:` under `jobs:`. Then enable branch
protection on `main` requiring both checks (repo Settings →
Branches), so a red build blocks merge.
