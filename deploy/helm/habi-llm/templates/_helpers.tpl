{{/* Names and labels shared by every template */}}

{{- define "habi-llm.fullname" -}}
{{- if contains .Chart.Name .Release.Name -}}
{{- .Release.Name | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- printf "%s-%s" .Release.Name .Chart.Name | trunc 63 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}

{{- define "habi-llm.selectorLabels" -}}
app.kubernetes.io/name: {{ .Chart.Name }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}

{{- define "habi-llm.labels" -}}
{{ include "habi-llm.selectorLabels" . }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version }}
habi/engine: {{ .Values.engine }}
{{- end -}}

{{- define "habi-llm.secretName" -}}
{{- .Values.apiKey.existingSecret | default (include "habi-llm.fullname" .) -}}
{{- end -}}

{{- define "habi-llm.servedModelName" -}}
{{- if eq .Values.engine "vllm" -}}{{ .Values.vllm.servedModelName }}{{- else -}}{{ .Values.llamacpp.servedModelName }}{{- end -}}
{{- end -}}

{{/* PromQL label matcher for this release's metrics. The ServiceMonitor adds these labels. */}}
{{- define "habi-llm.metricSelector" -}}
namespace="{{ .Release.Namespace }}",service="{{ include "habi-llm.fullname" . }}"
{{- end -}}

{{/* The queue: requests waiting for a slot */}}
{{- define "habi-llm.queueQuery" -}}
{{- if eq .Values.engine "vllm" -}}
sum(vllm:num_requests_waiting{ {{- include "habi-llm.metricSelector" . -}} })
{{- else -}}
sum(llamacpp:requests_deferred{ {{- include "habi-llm.metricSelector" . -}} })
{{- end -}}
{{- end -}}
