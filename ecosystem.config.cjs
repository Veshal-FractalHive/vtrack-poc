module.exports = {
    apps: [
        {
            name: "ether-elevate",
            script: "dist/index.js",
            cwd: "/home/ubuntu/projects/EasyElevate-Backend",
            instances: 1,               // or "max"
            exec_mode: "cluster",       // enables 0-downtime reloads
            autorestart: true,
            watch: false,               // disable watching in production
            max_memory_restart: "800M",
            env_internal: {
                NODE_ENV: "internal",
            },
            env_dev: {
                NODE_ENV: "dev",
            },
            env_prod: {
                NODE_ENV: "prod",
            }
        }
    ]
};