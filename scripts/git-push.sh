#!/usr/bin/env bash
# Sovereign git flow: add all → commit → push → pull-rebase → push
set -e
MSG="${1:-chore: update}"
git add -A
git status --short
git commit -m "$MSG" || { echo "Nothing to commit"; exit 0; }
if git push origin main; then
  echo "✅ Pushed"
else
  echo "⚠ Push rejected — pull --rebase"
  git pull --rebase origin main
  if [ -d .git/rebase-merge ] || [ -d .git/rebase-apply ]; then
    echo "🛑 Resolve conflicts, then: git add -A && git rebase --continue && git push origin main"
    git diff --name-only --diff-filter=U
    exit 1
  fi
  git push origin main
  echo "✅ Pushed after rebase"
fi
