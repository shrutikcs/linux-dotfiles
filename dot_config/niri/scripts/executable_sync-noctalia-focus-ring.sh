#!/usr/bin/env bash

set -euo pipefail

NOCTALIA_COLORS="${HOME}/.config/noctalia/colors.json"
NIRI_LAYOUT="${HOME}/.config/niri/cfg/layout.kdl"

if [[ ! -f "${NOCTALIA_COLORS}" || ! -f "${NIRI_LAYOUT}" ]]; then
    exit 0
fi

extract_color() {
    local key="$1"
    sed -nE "s/^[[:space:]]*\"${key}\":[[:space:]]*\"(#[0-9a-fA-F]{6,8})\".*/\\1/p" "${NOCTALIA_COLORS}" | head -n1
}

active_color="$(extract_color "mPrimary")"
inactive_color="$(extract_color "mOutline")"

if [[ -z "${active_color}" || -z "${inactive_color}" ]]; then
    exit 0
fi

tmp_file="$(mktemp)"
trap 'rm -f "${tmp_file}"' EXIT

awk -v active="${active_color}" -v inactive="${inactive_color}" '
    /^[[:space:]]*active-color / {
        sub(/"#[0-9a-fA-F]{6,8}"/, "\"" active "\"")
    }
    /^[[:space:]]*inactive-color / {
        sub(/"#[0-9a-fA-F]{6,8}"/, "\"" inactive "\"")
    }
    { print }
' "${NIRI_LAYOUT}" > "${tmp_file}"

if ! cmp -s "${tmp_file}" "${NIRI_LAYOUT}"; then
    mv "${tmp_file}" "${NIRI_LAYOUT}"
else
    rm -f "${tmp_file}"
fi

niri msg action load-config-file >/dev/null 2>&1 || true
