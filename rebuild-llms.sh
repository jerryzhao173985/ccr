#!/bin/bash

# Rebuild LLMS package with continuous execution fixes
echo "🔧 Rebuilding LLMS package with continuous execution fixes..."

cd /Users/jerry/llms

# Build the package
echo "📦 Building package..."
npm run build

# Link globally
echo "🔗 Linking package globally..."
npm link

# Return to CCR directory
cd /Users/jerry/ccr

# Link to updated package
echo "🔗 Linking CCR to updated LLMS package..."
npm link @jerryzhao173985/llms

echo "✅ Rebuild complete!"
echo ""
echo "Next steps:"
echo "1. Restart the router: cr restart"
echo "2. Run tests: node test-continuous-execution-fix.js"