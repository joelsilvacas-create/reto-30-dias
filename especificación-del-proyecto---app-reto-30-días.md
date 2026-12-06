# Especificación de Proyecto: App de Seguimiento Reto 30 Días

## 1. Visión General del Proyecto

Aplicación web progresiva (**PWA**) diseñada para dispositivos **Android**, enfocada en el control integral y seguimiento diario de un reto de transformación física de **30 días**. Permite gestionar rutinas de entrenamiento con sobrecarga progresiva (diferenciando cadencia estricta y repeticiones forzadas), registro de cardio, control nutricional basado en macronutrientes con conversión calórica automática y evolución de peso corporal, operando 100 % de forma local sin dependencia de servicios en la nube.

---

## 2. Arquitectura, Plataforma y Datos

* **Formato de entrega:** PWA (Progressive Web App) optimizada para navegadores móviles en Android (instalable en pantalla de inicio y con soporte *offline* mediante Service Worker y Manifest).
* **Almacenamiento de datos:** 100 % local en el dispositivo utilizando `localStorage` / `IndexedDB` (sin sincronización ni servidores en la nube).
* **Gestión de respaldos y exportación:**
  * **Exportar / Importar JSON:** Copia de seguridad completa de toda la base de datos local para restauración exacta en el mismo u otro dispositivo.
  * **Exportar CSV:** Exportación tabular de registros de entrenamiento, macros y peso corporal compatible con Microsoft Excel / Google Sheets.
* **Localización y formatos:**
  * Idioma: Español.
  * Unidad de peso: Kilogramos ($\text{kg}$).
  * Validación numérica: Soporte flexible para separador decimal (acepta tanto punto `.` como coma `,` sin errores de parseo).

---

## 3. Diseño e Interfaz de Usuario (UI/UX)

* **Tema visual:** Modo oscuro (*Dark Mode*) por defecto para comodidad visual en gimnasio y ahorro de batería.
* **Paleta de colores:** Fondo oscuro neutro (`#0F172A` / `#09090B`) con color de acento **Azul Eléctrico** (`#007BFF` / `#3B82F6`).
* **Temporizador de descanso:**
  * Ubicado de forma accesible en la vista activa de entrenamiento.
  * **Activación manual** (el usuario decide cuándo iniciarlo).
  * Botones de tiempos predefinidos (`60s`, `90s`, `120s`, `180s`) y controles de ajuste rápido (`+15s` / `-15s`).
  * Alerta sonora y por vibración (API `navigator.vibrate`) al llegar a `00:00`.

---

## 4. Módulo de Entrenamiento (Pesas y Cardio)

### 4.1. Gestión de Rutinas

* Creación, edición, reordenamiento y eliminación libre de días o bloques de entrenamiento.
* Creación y edición libre de ejercicios dentro de cada día (sin rutinas predefinidas bloqueadas).

### 4.2. Registro de Fuerza / Pesas (Sobrecarga Progresiva)

* **Referencia de sesión anterior:** Al seleccionar o desplegar un ejercicio, la interfaz muestra los datos de la última sesión registrada (peso, repeticiones limpias y forzadas) como **referencia visual encima de los campos vacíos**, sin auto-rellenar los campos de la sesión actual.
* **Campos por serie:**
  * **Peso ($\text{kg}$):** Carga utilizada en la serie.
  * **Repeticiones Limpias (`4-2-4`):** Número de repeticiones ejecutadas con cadencia estricta ($4\text{ s}$ excéntrica, $2\text{ s}$ pausa isométrica, $4\text{ s}$ concéntrica).
  * **Repeticiones Forzadas:** Número de repeticiones realizadas tras alcanzar el fallo muscular (subida asistida o con impulso para sostener en neutro y controlar la fase excéntrica lenta).
* **Notas del ejercicio:** Campo de texto libre por ejercicio para anotar sensaciones, ajustes de máquina o técnica.

### 4.3. Registro de Cardio

* Sección dedicada para registrar sesiones cardiovasculares con los siguientes campos:
  * **Tipo de actividad** (ej. Bicicleta estática, caminata inclinada, elíptica, etc.).
  * **Duración** (en minutos).
  * **Zona cardíaca** (ej. Z1, Z2, Z3, Z4, Z5).
  * **Calorías estimadas** ($\text{kcal}$).

---

## 5. Módulo de Nutrición (Macros y Calorías)

### 5.1. Conversión Calórica Automática

Cálculo en tiempo real de las calorías totales a partir de los gramos ingresados de cada macronutriente:

* **Proteínas ($\text{PT}$):** $4\text{ kcal/g}$
* **Carbohidratos ($\text{CH}$):** $4\text{ kcal/g}$
* **Grasas ($\text{GR}$):** $9\text{ kcal/g}$

$$
\text{Calorías Totales} = (\text{PT} \times 4) + (\text{CH} \times 4) + (\text{GR} \times 9)
$$

### 5.2. Metas Diarias y Progreso

* Configuración personalizable de objetivos diarios: Calorías totales ($\text{kcal}$) y gramos objetivo de $\text{PT}$, $\text{CH}$ y $\text{GR}$.
* Barras de progreso dinámicas que muestran lo **consumido**, lo **restante** (o excedente) y el porcentaje de cumplimiento del día.

### 5.3. Modalidad de Registro

* **Registro por momentos del día:** Desayuno, Almuerzo, Cena, Pre/Post Entreno, Snacks, etc., ingresando gramos de $\text{PT}$, $\text{CH}$ y $\text{GR}$.
* **Catálogo de Alimentos / Preparaciones Frecuentes:** Biblioteca personalizable donde el usuario guarda sus alimentos o comidas habituales con su aporte de macros para agregarlos al registro diario con un solo toque.

---

## 6. Módulo de Seguimiento del Reto de 30 Días

* **Contador de progreso:** Indicador visual del **Día 1 al Día 30** con fecha de inicio configurable por el usuario.
* **Calendario / Checklist de cumplimiento:** Matriz visual de los 30 días que marca diariamente si se cumplió con el entrenamiento y/o la meta de macros.
* **Métricas corporales:**
  * Registro periódico (semanal o libre) de **peso corporal ($\text{kg}$)**.
  * Gráfico lineal de evolución del peso a lo largo de los 30 días.
  * *(Nota: En esta versión se excluyen mediciones de perímetros corporales en centímetros).*

---

## 7. Estructura de Navegación Sugerida

1. **Hoy (Dashboard):** Resumen del día del reto (ej. Día 12/30), progreso rápido de macros/calorías y acceso directo al entrenamiento del día.
2. **Entrenar:** Gestión de rutinas, registro de series (Peso, Limpias 4-2-4, Forzadas), referencia de sesión anterior, cardio y temporizador de descanso.
3. **Nutrición:** Registro diario de comidas, catálogo de alimentos frecuentes y configuración de metas de macros.
4. **Progreso y Ajustes:** Calendario del reto de 30 días, gráfico de peso corporal, configuración de fecha de inicio y botones de Exportar/Importar respaldos (JSON / CSV).