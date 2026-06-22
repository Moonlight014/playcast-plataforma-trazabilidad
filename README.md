# PlayCast - Plataforma Web Centralizada

![React](https://img.shields.io/badge/React-18%2B-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5%2B-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-14%2B-000000?style=for-the-badge&logo=next.js&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Backend-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Database-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)

---

## Descripción
Desarrollé esta plataforma web como mi Proyecto de Título para resolver la ruptura de la trazabilidad pedagógica. Diseñé el sistema con el objetivo de centralizar la información de las sesiones, las evidencias audiovisuales y el seguimiento de metas, evitando el almacenamiento tradicional en silos aislados y proporcionando un acceso estructurado a los usuarios autorizados.

## Características Principales

- **Arquitectura de Tres Capas:** Estructuré la aplicación separando claramente la capa de presentación (React y Next.js), la lógica de negocio y la persistencia de datos (PostgreSQL gestionado mediante Supabase).
- **Seguridad a Nivel de Fila (RLS):** Implementé políticas de Row Level Security directamente en la base de datos para blindar de forma nativa la privacidad de la información sensible, limitando el acceso a los registros estrictamente según el rol de cada usuario.
- **Optimización Edge y Multimedia:** Integré Cloudflare como red de distribución de contenido perimetral (CDN), optimizando la entrega de las evidencias audiovisuales y reduciendo drásticamente la latencia al servir los recursos desde el nodo más cercano.
- **Gestión Pedagógica Integral:** Desarrollé módulos específicos para la administración de usuarios, el registro detallado de las sesiones y el monitoreo de los indicadores y resultados esperados.

## Instalación Local
Para levantar este proyecto en un entorno de desarrollo local, sigue estos pasos:

1. Clona este repositorio en tu directorio de trabajo.
2. Ejecuta `npm install` en la raíz del proyecto para instalar todas las dependencias necesarias.
3. Duplica el archivo `.env.example`, renómbralo a `.env` y configura tus credenciales locales (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `DATABASE_URL`, etc.).
4. (Opcional) Si necesitas replicar el esquema estructural de la base de datos, ejecuta los scripts de migración ubicados en los directorios `/sqlRaiz` o `/sqlServer`.
5. Inicia el servidor de desarrollo ejecutando `npm run dev`.

> **Nota de Autoría y Privacidad:** Desarrollé este ecosistema de forma íntegra e individual. Para proteger la información sensible en este portafolio público, no se incluyen claves reales, secretos de infraestructura ni volcados de datos de los usuarios.
