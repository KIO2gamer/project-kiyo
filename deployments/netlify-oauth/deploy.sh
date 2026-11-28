#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

echo "Installing Netlify OAuth dependencies..."
npm ci

if ! npx netlify status >/dev/null 2>&1; then
    echo "Log in to Netlify to continue."
    npx netlify login
fi

echo "Deploying the configured public directory and functions to production..."
npx netlify deploy --prod --dir=public --functions=netlify/functions