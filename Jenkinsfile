pipeline {
    agent any
    options {
        timestamps()
        disableConcurrentBuilds()
        buildDiscarder(logRotator(numToKeepStr: '20'))
    }
    environment {
        IMAGE_NAME     = 'taskboard'
        REGISTRY       = 'docker.io/aniruddham817'
        IMAGE_TAG      = "${env.BUILD_NUMBER}-${env.GIT_COMMIT?.take(7) ?: 'local'}"
        SONAR_PROJECT  = 'taskboard'
        TRIVY_SEVERITY = 'HIGH,CRITICAL'
    }
    stages {
        stage('Checkout') {
            steps { checkout scm }
        }
        stage('Install & syntax check') {
            steps {
                dir('app/backend') {
                    sh 'npm install --no-audit --no-fund'
                    sh 'node --check server.js'
                }
            }
        }
        stage('OWASP Dependency-Check') {
            steps {
                dependencyCheck(
                    additionalArguments: '--scan ./app --format HTML --format XML --out dependency-check-report',
                    odcInstallation: 'dependency-check'
                )
                dependencyCheckPublisher(
                    pattern: 'dependency-check-report/dependency-check-report.xml',
                    failedTotalCritical: 1,
                    failedTotalHigh: 5
                )
            }
        }
        stage('SonarQube analysis') {
            steps {
                withSonarQubeEnv('sonarqube') {
                    sh "sonar-scanner -Dsonar.projectKey=${SONAR_PROJECT} -Dsonar.sources=app -Dsonar.exclusions=**/node_modules/**"
                }
            }
        }
        stage('Quality gate') {
            steps {
                timeout(time: 5, unit: 'MINUTES') {
                    waitForQualityGate abortPipeline: true
                }
            }
        }
        stage('Docker build') {
            steps {
                sh "docker build -t ${REGISTRY}/${IMAGE_NAME}:${IMAGE_TAG} app/"
            }
        }
        stage('Trivy image scan') {
            steps {
                sh "trivy image --severity ${TRIVY_SEVERITY} --exit-code 1 --ignore-unfixed ${REGISTRY}/${IMAGE_NAME}:${IMAGE_TAG}"
            }
        }
        stage('Push image') {
            when { branch 'main' }
            steps {
                withCredentials([usernamePassword(
                    credentialsId: 'registry-credentials',
                    usernameVariable: 'REGISTRY_USER',
                    passwordVariable: 'REGISTRY_PASSWORD'
                )]) {
                    sh 'echo "$REGISTRY_PASSWORD" | docker login -u "$REGISTRY_USER" --password-stdin'
                    sh "docker push ${REGISTRY}/${IMAGE_NAME}:${IMAGE_TAG}"
                }
            }
        }
        stage('Update deployment tag (GitOps)') {
            when { branch 'main' }
            steps {
                // Argo CD reconciles EKS from Git, so publishing a release
                // means committing the new image tag to the Helm values.
                sh 'sed -i "s/^  tag:.*/  tag: ${IMAGE_TAG}/" helm/devsecops-platform/values.yaml'
                sh 'git config user.name "jenkins-ci"'
                sh 'git config user.email "jenkins-ci@localhost"'
                sh 'git add helm/devsecops-platform/values.yaml'
                sh "git commit -m 'ci: deploy taskboard ${IMAGE_TAG}' || echo 'No tag change to commit'"
                echo 'Push that commit with your Git credentials; Argo CD will sync EKS automatically.'
            }
        }
    }
    post {
        always {
            archiveArtifacts artifacts: 'dependency-check-report/**', allowEmptyArchive: true
            sh 'docker logout || true'
        }
        failure {
            echo 'Pipeline failed a gate. Fix the reported issue instead of bypassing the scan.'
        }
    }
}
