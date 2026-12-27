# Everything habi's model server needs, from an empty machine to a tested deployment:
#   1. a Kubernetes cluster
#   2. monitoring (Prometheus, Alertmanager, Grafana) and autoscaling (KEDA)
#   3. the habi-llm chart
#
# Here the cluster is kind (Kubernetes in Docker), so it's free and runs on a laptop or in CI.
# In production only step 1 changes: a managed cluster with a GPU node pool, for example
# google_container_cluster + google_container_node_pool with an L4 per node.

resource "kind_cluster" "habi" {
  name            = var.cluster_name
  node_image      = var.node_image
  wait_for_ready  = true
  kubeconfig_path = abspath("${path.module}/kubeconfig")
}

# Helm talks to the new cluster with the credentials kind just created
provider "helm" {
  kubernetes = {
    host                   = kind_cluster.habi.endpoint
    client_certificate     = kind_cluster.habi.client_certificate
    client_key             = kind_cluster.habi.client_key
    cluster_ca_certificate = kind_cluster.habi.cluster_ca_certificate
  }
}

resource "helm_release" "monitoring" {
  name             = "monitoring"
  namespace        = "monitoring"
  create_namespace = true
  repository       = "oci://ghcr.io/prometheus-community/charts"
  chart            = "kube-prometheus-stack"
  version          = "96.9.3"
  values           = [file("${path.module}/../monitoring/kube-prometheus-stack.yaml")]
  timeout          = 900
}

resource "helm_release" "keda" {
  name             = "keda"
  namespace        = "keda"
  create_namespace = true
  repository       = "https://kedacore.github.io/charts"
  chart            = "keda"
  version          = "2.21.2"
  values           = [file("${path.module}/../monitoring/keda.yaml")]
  timeout          = 600
}

resource "random_password" "api_key" {
  length  = 48
  special = false
}

resource "helm_release" "habi_llm" {
  name             = "habi-llm"
  namespace        = "habi"
  create_namespace = true
  chart            = "${path.module}/../helm/habi-llm"
  values           = [file("${path.module}/../helm/habi-llm/${var.habi_values}")]
  set_sensitive = [{
    name  = "apiKey.value"
    value = random_password.api_key.result
  }]
  # The first start downloads the model
  timeout = 900

  # The chart uses their ServiceMonitor, PrometheusRule and ScaledObject types
  depends_on = [helm_release.monitoring, helm_release.keda]
}
