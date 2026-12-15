
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';

const backendHits = new Counter('backend_hits');

export const options = {
    stages: [
        { duration: '10s', target: 10 },
        { duration: '20s', target: 30 },
        { duration: '30s', target: 30 },
        { duration: '10s', target: 0 },
    ],

    thresholds: {
        http_req_failed: ['rate<0.01'],
        http_req_duration: ['p(95)<300'],
        checks: ['rate>0.99'],
    },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8080';

export default function () {
    // Tes health backend melalui Nginx
    const health = http.get(`${BASE_URL}/health`);

    check(health, {
        'health status is 200': (r) => r.status === 200,
    });

    const backendID = health.headers['X-Handled-By'] || 'unknown';
    backendHits.add(1, { backend: backendID });

    // Tes endpoint menu melalui Nginx
    // Tes endpoint menu melalui Nginx
    const menu = http.get(`${BASE_URL}/api/menu`);

    check(menu, {
        'menu status is 200': (r) => r.status === 200,
    });

    const menuBackendID = menu.headers['X-Handled-By'] || 'unknown';
    backendHits.add(1, { backend: menuBackendID });

    sleep(1);
}
