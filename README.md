# DevSecOps GitOps Platform on Amazon EKS

A small three-tier task board used as a vehicle for a complete, security-aware
delivery pipeline: code is scanned before an image is built, the image is
scanned before it is published, and Kubernetes state is reconciled from Git
by Argo CD instead of being changed by hand.

Built and maintained by **Aniruddha Mule** ([@aniruddham817](https://github.com/aniruddham817)).

## Screenshots

![TaskBoard app running locally with tasks loaded from the API](docs/screenshots/taskboard.png)

*TaskBoard app running locally with tasks loaded from the API.*

![TaskBoard after adding DevOps tasks and completing two of them](docs/screenshots/taskboard-completed.png)

*TaskBoard after adding DevOps tasks and completing two of them.*

![DevSecOps pipeline: OWASP, SonarQube and Trivy gates before ArgoCD](docs/screenshots/pipeline-architecture.png)

*DevSecOps pipeline: OWASP, SonarQube and Trivy gates before ArgoCD.*

![Platform architecture with Helm, EKS, Prometheus and Grafana](docs/screenshots/platform-architecture.png)

*Platform architecture with Helm, EKS, Prometheus and Grafana.*

## Architecture

```mermaid
flowchart LR
    Dev[Developer] -->|git push| Git[(Git repository)]
    Git --> Jenkins[Jenkins pipeline]
    subgraph CI[Continuous integration]
        Jenkins --> OWASP[OWASP Dependency-Check]
        Jenkins --> Sonar[SonarQube analysis]
        Jenkins --> Build[Docker image build]
        Build --> Trivy[Trivy image scan]
    end
    Trivy -->|clean image| Registry[(Container registry)]
    Git -->|desired state| Argo[Argo CD]
    Argo -->|sync| EKS
    Registry -->|pull image| EKS
    subgraph EKS[Amazon EKS cluster]
        Ingress[Ingress] --> Service[Service]
        Service --> Pods[TaskBoard pods<br/>Node.js API + static UI]
        Pods --> Mongo[(MongoDB)]
        Pods -.->|metrics| Prom[Prometheus]
        Prom --> Grafana[Grafana dashboards]
    end
    User[User] --> Ingress
```

## Tech stack

| Layer | Technology | Purpose |
| --- | --- | --- |
| Frontend | HTML, CSS, vanilla JavaScript | Static task-board UI, no build step |
| Backend | Node.js (built-in `http` server) | REST API and static file serving |
| Database | MongoDB | Task storage (in-memory fallback for local demos) |
| Containers | Docker, Docker Compose | Reproducible local stack |
| CI | Jenkins | Build, test and security gates |
| Security scanning | OWASP Dependency-Check, SonarQube, Trivy | Dependency, code-quality and image scanning |
| Orchestration | Kubernetes on Amazon EKS | Production runtime |
| Packaging | Helm | Parameterised Kubernetes deployment |
| GitOps | Argo CD | Continuous reconciliation from Git |
| Observability | Prometheus, Grafana | Metrics, dashboards and alerting |

## How it works

1. A push triggers the `Jenkinsfile` pipeline.
2. Dependencies are audited with OWASP Dependency-Check and the source is
   analysed by SonarQube. Either gate can fail the build.
3. Jenkins builds the Docker image and scans it with Trivy. Only an image
   that passes the severity threshold is tagged and pushed.
4. The new image tag is committed to the Helm values in Git.
5. Argo CD notices the change, compares the cluster with Git, and syncs the
   EKS namespace until they match. Drift is corrected automatically.
6. Prometheus scrapes the application and cluster; Grafana visualises
   request rate, latency, pod restarts and resource usage.

The application itself is deliberately tiny — a task list with
`GET /api/tasks`, `POST /api/tasks`, `PATCH /api/tasks/:id` and
`GET /health` — so the pipeline, not the app, is the interesting part.

## Repository layout

```text
app/
  backend/          Node.js API (server.js, package.json)
  frontend/         Static UI served by the API process
  Dockerfile        Multi-stage image for the app tier
docker-compose.yml  Local app + MongoDB stack
Jenkinsfile         CI pipeline with security gates
k8s/                Plain Kubernetes manifests for EKS
helm/               Helm chart for the same workload
argocd/             Argo CD Application definition
monitoring/         Prometheus / Grafana setup notes
```

## Run it locally

Requirements: Docker with the Compose plugin.

```bash
git clone https://github.com/aniruddham817/devsecops-gitops-eks-platform.git
cd devsecops-gitops-eks-platform
docker compose up --build
```

Open <http://localhost:3000>. The API health check is at
<http://localhost:3000/health>. Stop the stack with `docker compose down`
(add `-v` to also delete the MongoDB volume).

Without Docker, the API runs on its own with an in-memory store:

```bash
cd app/backend
node server.js        # then open http://localhost:3000
```

## Deploy to EKS

Prerequisites: an EKS cluster, `kubectl` configured for it, Helm 3, and
Argo CD installed in the cluster.

### Option A — plain manifests

```bash
docker build -t <registry>/taskboard:1.0.0 app/
docker push <registry>/taskboard:1.0.0
# set that image in k8s/deployment.yaml, then:
kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/configmap.yaml -f k8s/secret.example.yaml
kubectl apply -f k8s/mongo.yaml
kubectl apply -f k8s/deployment.yaml -f k8s/service.yaml -f k8s/ingress.yaml
kubectl -n taskboard rollout status deployment/taskboard
```

> `k8s/secret.example.yaml` contains placeholder values only. Create the
> real secret from your own credentials and never commit it.

### Option B — Helm

```bash
helm upgrade --install taskboard helm/devsecops-platform \
  --namespace taskboard --create-namespace \
  --set image.repository=<registry>/taskboard \
  --set image.tag=1.0.0
```

### Option C — GitOps with Argo CD (recommended)

Edit `argocd/application.yaml` to point at your fork, then:

```bash
kubectl apply -f argocd/application.yaml
```

Argo CD will create the namespace, deploy the Helm chart, and keep the
cluster in sync with Git from then on. Rollback is a `git revert`.

### CI setup

The `Jenkinsfile` expects a SonarQube server named `sonarqube`, the OWASP
Dependency-Check and Trivy tools on the agent, and registry credentials
stored as `registry-credentials`. Adjust the environment block at the top
of the file for your registry and image name.

## Monitoring

See [`monitoring/README.md`](monitoring/README.md) for installing the
kube-prometheus-stack, the dashboards worth importing first, and starter
alerts for this workload.

## What I learned

- **Shift security left, but keep gates fast.** Dependency and code scans
  run before the image build so failures surface in minutes, while the
  Trivy image scan catches OS-package CVEs that source scanners miss.
- **Git as the single source of truth.** Once Argo CD owned deployment,
  "what is running?" stopped being a guessing game — the answer is always
  the current commit, and rollback is just reverting it.
- **Helm values beat copied YAML.** One chart serves dev and prod; only
  `values.yaml` overrides (replicas, image tag, resources) change.
- **Health endpoints matter.** Readiness and liveness probes against
  `/health` made rolling updates on EKS boring, which is the goal.
- **Secrets do not belong in Git.** Even in a learning project, only an
  example secret is committed; real values come from the cluster.

## Inspiration & Credits

This project was inspired by the DevSecOps/GitOps project concept in
[NotHarshhaa/DevOps-Projects](https://github.com/NotHarshhaa/DevOps-Projects)
(DevOps-Project-40). It is Aniruddha's own implementation, written from
scratch for learning: the application code, manifests, Helm chart and
pipeline in this repository are original work and do not reproduce the
original project's code or structure. Credit to the original author for
the project idea and learning path.
