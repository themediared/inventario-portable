#!/bin/bash

# Script para hacer push a GitHub
# Este script te pedirá tus credenciales de GitHub una vez

echo "🚀 Conectando con GitHub..."
echo ""

# Asegurar que estamos en la rama main
git checkout main

# Intentar hacer push
echo "📤 Subiendo código a GitHub..."
echo ""
echo "💡 Si te pide credenciales:"
echo "   - Username: themediared"
echo "   - Password: Usa un Personal Access Token (no tu contraseña)"
echo "   - Para crear un token: https://github.com/settings/tokens"
echo ""

git push -u origin main

if [ $? -eq 0 ]; then
    echo ""
    echo "✅ ¡Código subido exitosamente a GitHub!"
    echo "🌐 Repositorio: https://github.com/themediared/inventario-portable"
else
    echo ""
    echo "❌ Error al subir el código."
    echo "💡 Asegúrate de tener un Personal Access Token configurado."
    echo "   Crea uno en: https://github.com/settings/tokens"
fi

