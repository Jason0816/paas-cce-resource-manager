# Contributing to CCE Resource Manager (DPRM)

Thank you for your interest in contributing! This document outlines the process and guidelines for contributing to this project.

## Table of Contents

- [Developer Certificate of Origin (DCO)](#developer-certificate-of-origin-dco)
- [Fork Workflow](#fork-workflow)
- [Development Environment](#development-environment)
- [Code Standards](#code-standards)
- [Testing](#testing)
- [Pull Request Process](#pull-request-process)
- [Code Review Guidelines](#code-review-guidelines)

---

## Developer Certificate of Origin (DCO)

This project requires all contributors to sign off on their commits, certifying that they have the right to submit the work under the project's open source license (MIT).

### What is DCO?

The Developer Certificate of Origin (DCO) is a lightweight way for contributors to certify that they wrote or otherwise have the right to submit the code they are contributing. It was introduced by the Linux Foundation and is used by many open source projects.

The full text of the DCO can be found at: https://developercertificate.org/

In short, by signing off, you certify that:

1. The contribution was created in whole or in part by you and you have the right to submit it under the open source license; or
2. The contribution is based upon previous work that is covered by an appropriate open source license and you have the right to modify and submit it; or
3. The contribution was provided directly to you by some other person who certified (1) or (2), and you have not modified it.

### How to Sign Off

Add a `Signed-off-by` line to every Git commit message:

```
feat: add multi-region resource summary dashboard

Signed-off-by: Zhang San <zhangsan@example.com>
```

You can add this automatically when committing:

```bash
git commit -s -m "your commit message"
```

> **Note:** The `Signed-off-by` line must include your **real name** and a valid email address. Pseudonyms or anonymous contributions are not accepted.

---

## Fork Workflow

This project follows the standard fork-and-pull-request workflow:

### Step 1: Fork the Repository

1. Click the **Fork** button on the project's repository page.
2. Clone your fork locally:

   ```bash
   git clone https://github.com/YOUR_USERNAME/cce-resource-manager.git
   cd cce-resource-manager
   ```

3. Add the upstream repository as a remote:

   ```bash
   git remote add upstream https://github.com/ORIGINAL_OWNER/cce-resource-manager.git
   ```

### Step 2: Create a Branch

Always create a feature branch from `main` for your work:

```bash
git checkout main
git pull upstream main
git checkout -b feature/your-feature-name
```

Use descriptive branch names with a category prefix:

| Prefix      | Purpose                              |
|-------------|--------------------------------------|
| `feature/`  | New feature or enhancement           |
| `fix/`      | Bug fix                              |
| `docs/`     | Documentation only                   |
| `refactor/` | Code restructuring (no behavior change) |
| `test/`     | Adding or updating tests             |
| `chore/`    | Build, CI, or tooling changes        |

### Step 3: Make Your Changes

Follow the [Code Standards](#code-standards) below. Keep commits focused and atomic — one logical change per commit.

### Step 4: Keep Your Branch Up to Date

Before submitting a PR, rebase onto the latest upstream `main`:

```bash
git fetch upstream
git rebase upstream/main
```

Resolve any conflicts locally, then force-push your branch:

```bash
git push --force-with-lease origin feature/your-feature-name
```

### Step 5: Submit a Pull Request

1. Push your branch to your fork.
2. Open a pull request against the upstream `main` branch.
3. Fill in the PR template completely.
4. Link any related issues using keywords (e.g., `Closes #42`).

---

## Development Environment

### Prerequisites

- **Python 3.10+** with `pip`
- **Node.js 18+** with `npm`
- **Docker & Docker Compose** (optional, for containerized development)

### Backend Setup

```bash
cd backend
python -m venv venv
# Activate the virtual environment:
# Windows: .\venv\Scripts\activate
# Linux/macOS: source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

The backend runs at `http://localhost:8000`. Interactive API docs are available at `http://localhost:8000/docs`.

### Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

The frontend runs at `http://localhost:5173` and proxies `/api` requests to the backend.

### Docker Setup

```bash
docker compose up -d --build
```

### Environment Variables

The backend reads these environment variables for Huawei Cloud integration:

| Variable                      | Description                     |
|-------------------------------|---------------------------------|
| `HUAWEI_CLOUD_AK`             | Huawei Cloud Access Key ID      |
| `HUAWEI_CLOUD_SK`             | Huawei Cloud Secret Access Key  |
| `PROJECT_ID`                  | Huawei Cloud Project ID         |

These are **not required** for local development — the application functions without cloud sync.

---

## Code Standards

### General Principles

- **Readability first.** Write code for humans, not just machines.
- **Consistency.** Match the style and patterns already present in the file you're editing.
- **Document intent.** Comments should explain *why*, not *what*.
- **Keep it simple.** Prefer straightforward solutions over clever ones.

### Python (Backend)

Follow [PEP 8](https://peps.python.org/pep-0008/) with these project-specific conventions:

**Naming:**
- Modules: `snake_case` (`gap_service.py`, `sync_service.py`)
- Functions: `snake_case` (`calculate_gap()`, `allocate_supply()`)
- Classes: `PascalCase` (`GapService`, `AuditLog`)
- Variables: `snake_case` (`available_resources`, `region_id`)

**Type Hints:**

All public functions and methods must have complete type annotations:

```python
from typing import Optional
from sqlalchemy.orm import Session

def calculate_gap(
    db: Session,
    region_id: int,
    business_id: Optional[int] = None,
) -> list[dict]:
    """Calculate resource gap for the given region."""
    ...
```

**API Response Format:**

All API endpoints must return responses using the standard wrapper:

```python
from utils.response import success_response, error_response

@router.get("/items")
def list_items(db: Session = Depends(get_db)):
    items = service.get_all(db)
    return success_response(data=items)

@router.get("/items/{item_id}")
def get_item(item_id: int, db: Session = Depends(get_db)):
    item = service.get_by_id(db, item_id)
    if not item:
        return error_response(code=404, message="Item not found")
    return success_response(data=item)
```

The standard response format is:
```json
{
  "code": 0,
  "data": { ... },
  "message": ""
}
```

**Imports:**

Order imports in three groups, separated by blank lines:

```python
# 1. Standard library
import json
from datetime import datetime
from typing import Optional

# 2. Third-party packages
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

# 3. Local modules
from database import get_db
from schemas.region import RegionResponse
from services.region_service import RegionService
```

**Docstrings:**

All modules, classes, and public functions should have docstrings:

```python
"""
Module: gap_service

Computes resource gaps by comparing business requirements
against available supplies across regions, applying spec
replacement rules where applicable.
"""

def compute_gap(db: Session, region_id: int) -> list[GapResult]:
    """
    Compute the resource gap for a given region.

    Compares all business requirements against available cluster
    supplies, applying spec replacement rules to find alternative
    matches. Returns a list of gap results sorted by priority.
    """
    ...
```

### TypeScript / React (Frontend)

**Naming:**
- Components: `PascalCase` (`RegionSelector.tsx`, `GapAnalysis.tsx`)
- Hooks: `camelCase` with `use` prefix (`useResizableColumns.ts`)
- Utilities: `camelCase` (`requestCache.ts`)
- Types files: `camelCase` (`region.ts`, `business.ts`)
- API modules: `camelCase` (`regionApi.ts`, `gapApi.ts`)

**TypeScript:**

- Use TypeScript interfaces for component props and API response types.
- Avoid `any` — use `unknown` or proper type definitions instead.
- All new components should use `React.FC<Props>` or explicit return type annotation.

```typescript
interface RegionSelectorProps {
  value?: number;
  onChange?: (regionId: number) => void;
  allowAll?: boolean;
}

const RegionSelector: React.FC<RegionSelectorProps> = ({
  value,
  onChange,
  allowAll = false,
}) => {
  // ...
};
```

**API Modules:**

Follow the existing pattern for API clients:

```typescript
import apiClient from './apiClient';
import { Region } from '../types/region';

export const regionApi = {
  getAll: () => apiClient.get<Region[]>('/regions'),
  getById: (id: number) => apiClient.get<Region>(`/regions/${id}`),
  create: (data: Partial<Region>) => apiClient.post<Region>('/regions', data),
  update: (id: number, data: Partial<Region>) =>
    apiClient.put<Region>(`/regions/${id}`, data),
  delete: (id: number) => apiClient.delete(`/regions/${id}`),
};
```

**React Patterns:**

- Use functional components and hooks exclusively (no class components).
- Use React Context for global state (see `RegionContext` for the established pattern).
- Use Ant Design components for UI consistency.
- Use ECharts via the established wrapper pattern for charts.

### Commit Messages

Follow the [Conventional Commits](https://www.conventionalcommits.org/) format:

```
<type>(<scope>): <description>

[optional body]

Signed-off-by: Your Name <your.email@example.com>
```

**Types:** `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`, `perf`

**Examples:**

```
feat(dashboard): add regional resource utilization trend chart
fix(gap): correct shared-pool allocation when multiple businesses match
docs(api): document gap analysis endpoints
refactor(services): extract common query logic into BaseService
test(gap): add edge cases for multi-spec replacement rules
```

---

## Testing

### Backend Tests

Tests use Python's `unittest` framework and run against an in-memory SQLite database:

```bash
cd backend
python -m pytest tests/ -v
# or:
python -m unittest discover tests/ -v
```

**Guidelines:**
- New features must include tests covering the happy path and edge cases.
- Bug fixes should include a regression test that fails before the fix.
- Use the existing test patterns in `tests/conftest.py` for database setup.

### Frontend Tests

Frontend tests are not yet configured. If adding tests, prefer **Vitest** + **React Testing Library** to align with the Vite toolchain.

---

## Pull Request Process

### Before You Submit

- [ ] Code follows the [Code Standards](#code-standards) above.
- [ ] All existing tests pass (`python -m pytest tests/ -v`).
- [ ] New tests are added for new functionality.
- [ ] Branch is rebased onto the latest upstream `main`.
- [ ] Every commit includes a `Signed-off-by` line (DCO).
- [ ] Commit messages follow Conventional Commits format.
- [ ] No commented-out code or debug logging remains.
- [ ] No secrets, keys, or credentials are included.

### Pull Request Template

```markdown
## Summary
<!-- Briefly describe what this PR does. -->

## Related Issues
<!-- Link related issues: Closes #123, Related to #456 -->

## Type of Change
- [ ] Bug fix
- [ ] New feature
- [ ] Documentation
- [ ] Refactoring
- [ ] Other (please describe):

## Testing
<!-- Describe how you tested your changes. -->

## Screenshots (if applicable)
<!-- Add screenshots for UI changes. -->

## Checklist
- [ ] DCO signed (all commits have Signed-off-by)
- [ ] Code follows project standards
- [ ] Tests added/updated
- [ ] All tests pass
- [ ] Branch is rebased on upstream main
```

---

## Code Review Guidelines

### For Contributors

- **Be patient.** Reviewers are often volunteers with limited time.
- **Be responsive.** Reply to feedback and make requested changes promptly.
- **Be receptive.** Review feedback is about the code, not about you.
- **Explain your choices.** If you disagree with a suggestion, explain your reasoning respectfully.
- **Keep PRs small.** Aim for under 400 lines changed. Large PRs are harder to review thoroughly and take longer to merge.

### For Reviewers

- **Be respectful.** Critique the code, not the person.
- **Be specific.** Point to exact lines and explain *why* a change is suggested.
- **Be constructive.** When pointing out a problem, suggest an alternative approach when possible.
- **Distinguish severity.** Use prefixes to indicate whether feedback is blocking:

| Prefix          | Meaning                                          |
|-----------------|--------------------------------------------------|
| `[blocking]`    | Must be addressed before merge                   |
| `[suggestion]`  | Nice to have, but not required                   |
| `[question]`    | Seeking clarification, not requesting a change   |
| `[praise]`      | Well done — no action needed                     |

- **Focus on what matters.** Prioritize correctness, security, and architectural fit over stylistic preferences.

### What Reviewers Look For

1. **Correctness:** Does the code do what it claims? Are edge cases handled?
2. **Security:** Is user input validated? Are SQL injections prevented? Are secrets protected?
3. **Performance:** Are there N+1 queries? Unnecessary re-renders? Missing indexes?
4. **Architecture:** Does it fit the project's patterns? Is the right layer (router/service/model)?
5. **Maintainability:** Is the code clear? Are names descriptive? Are complex sections commented?
6. **Testing:** Do tests cover the important paths? Are there regression tests for bug fixes?

---

## Questions?

If you have questions about contributing, please open an issue on the repository.

**Thank you for contributing to CCE Resource Manager! 🎉**
