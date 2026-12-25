{{- define "devsecops-platform.name" -}}
{{- .Chart.Name | trunc 63 | trimSuffix "-" -}}
{{- end -}}
{{- define "devsecops-platform.fullname" -}}
{{- printf "%s-%s" .Release.Name (include "devsecops-platform.name" .) | trunc 63 | trimSuffix "-" -}}
{{- end -}}
{{- define "devsecops-platform.labels" -}}
app.kubernetes.io/name: {{ include "devsecops-platform.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version }}
{{- end -}}
{{- define "devsecops-platform.selectorLabels" -}}
app.kubernetes.io/name: {{ include "devsecops-platform.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}
