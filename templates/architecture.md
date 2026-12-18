---
title: Architecture
summary: 
type: topic
---
<!-- ctx:stub -->
# Architecture

## Shape
<!-- guide: The architecture in one paragraph, then a mermaid flowchart of the main components and the direction of calls and data between them. Name components the way the code does. -->

## Components
<!-- guide: One row per component: what it is responsible for, where it lives, which module doc describes it. -->
| Component | Responsibility | Code | Doc |
|---|---|---|---|

## Runtime topology
<!-- guide: What actually runs: processes, services, workers, scheduled jobs, serverless functions. How each is started (cite the command or config) and how they find each other. -->

## Key flows
<!-- guide: The 2–5 flows that define the system (request lifecycle, the main write path, a background job, authentication …). Each as numbered steps with `path:line` citations, from entry point to side effects. -->

## Data
<!-- guide: Where state lives (databases, caches, files, external systems), the main entities and relationships, who owns writes to what, how schema changes are made. -->

## Cross-cutting concerns
<!-- guide: How each is handled and where: configuration, authentication/authorization, errors, logging/metrics, validation, caching, concurrency. A short paragraph each. Where one does not exist, say so — absence is information. -->

## Boundaries and rules
<!-- guide: The dependency directions the code respects (what may import what), layering, public versus internal surfaces. Note where a rule is violated. -->

## Extension points
<!-- guide: How to add the common things — a new endpoint, entity, job, command, integration: which files to touch, in what order, following which existing example. -->
