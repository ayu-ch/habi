output "kubeconfig" {
  description = "Point kubectl at the cluster with: export KUBECONFIG=<this>"
  value       = kind_cluster.habi.kubeconfig_path
}

output "api_key" {
  description = "Key for the model server. Show it with: terraform output -raw api_key"
  value       = random_password.api_key.result
  sensitive   = true
}

output "next_steps" {
  value = <<-EOT
    export KUBECONFIG=${kind_cluster.habi.kubeconfig_path}
    helm -n habi test habi-llm --logs
    kubectl -n monitoring port-forward svc/monitoring-grafana 3000:80     # Grafana on localhost:3000
    kubectl -n monitoring port-forward svc/kps-prometheus 9090            # Prometheus on localhost:9090
    kubectl -n monitoring port-forward svc/kps-alertmanager 9093          # Alertmanager on localhost:9093
  EOT
}
