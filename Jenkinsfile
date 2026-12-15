pipeline {
    agent any

    stages {
        stage('Checkout SCM') {
            steps {
                checkout scm
            }
        }

        stage('Syntax & Integrity Test') {
            steps {
                sh 'python3 -m py_compile backend/app.py'
                sh 'docker compose config -q'
            }
        }

        stage('Build & Scale Deploy') {
            steps {
                sh 'docker compose -p pre-order-canteen up -d --build --scale backend=2'
            }
        }

        stage('Health Check Verification') {
            steps {
                sh '''
                    sleep 5
                    curl -fsS http://host.docker.internal:8080/api/health
                '''
            }
        }
    }
}