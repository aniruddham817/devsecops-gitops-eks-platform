# Monitoring with Prometheus and Grafana

The workload is monitored with the community kube-prometheus-stack chart,
which installs Prometheus, Grafana, Alertmanager, node-exporter and
kube-state-metrics in one release.

## Install

```bash
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update
helm upgrade --install monitoring prometheus-community/kube-prometheus-stack \
  --namespace monitoring --create-namespace \
  --values monitoring/kube-prometheus-values.yaml
```

## Access Grafana

```bash
kubectl -n monitoring port-forward svc/monitoring-grafana 3001:80
# open http://localhost:3001 (user: admin; change the password in the values file)
```

## Dashboards to import first

| Dashboard | Grafana ID | Why |
| --- | --- | --- |
| Kubernetes / Compute Resources / Namespace (Pods) | 15758 | CPU and memory per pod in the `taskboard` namespace |
| Kubernetes / Views / Global | 15757 | Cluster-wide health at a glance |
| Node Exporter Full | 1860 | EKS node CPU, memory, disk and network |

## What to watch for this workload

- **Pod restarts and readiness** — a rising restart count usually means a
  bad image tag or a missing secret, visible before users complain.
- **CPU vs. request** — if sustained usage approaches the limit, raise the
  request or enable the chart's HPA instead of letting throttling add latency.
- **Ingress 5xx rate** — separates "app is down" from "app is slow".
- **MongoDB volume usage** — the demo StatefulSet has a small PVC; alert
  before it fills.

## Alerts

Starter PrometheusRule alerts live in
[`prometheus-rules.yaml`](prometheus-rules.yaml): pod crash-looping,
deployment replicas unavailable, and high container CPU. Tune thresholds
to your cluster before relying on them.
