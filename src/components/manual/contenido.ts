/**
 * Contenido del Manual de uso. Cada sección dice a qué capítulo pertenece,
 * qué permiso hace falta (si alguno) y los pasos o explicaciones.
 * Para actualizar el manual basta con editar este archivo.
 */
export interface Seccion {
  id: string;
  titulo: string;
  /** Permiso necesario para usarlo (se muestra como etiqueta). */
  permiso?: string;
  intro?: string;
  pasos?: string[];
  puntos?: string[];
  ojo?: string[];
}
export interface Capitulo {
  id: string;
  emoji: string;
  titulo: string;
  color: string;
  resumen: string;
  secciones: Seccion[];
}

export const MANUAL: Capitulo[] = [
  {
    id: 'inicio',
    emoji: '🚀',
    titulo: 'Primeros pasos',
    color: '#1976d2',
    resumen: 'Cómo entrar, moverse por la app y cambiar tu clave.',
    secciones: [
      {
        id: 'entrar',
        titulo: 'Entrar a la app',
        pasos: [
          'Abre la página del Cruce de Inventarios en el navegador (computador, tablet o celular).',
          'Escribe tu correo y tu contraseña. La primera vez, el administrador te envía un enlace para crear tu contraseña.',
          'Si olvidaste la clave, pídele al administrador un enlace nuevo o que te asigne una clave.',
        ],
        ojo: ['La cuenta es la misma del Informe de Rentabilidad: si cambias la clave aquí, también cambia allá.'],
      },
      {
        id: 'menu',
        titulo: 'El menú',
        puntos: [
          'A la izquierda está la barra con los módulos. Pasa el mouse por cada ícono para ver su nombre.',
          'Arriba se ve el nombre del módulo o la pantalla en la que estás.',
          'Solo ves los módulos y pantallas que el administrador te habilitó. Si te falta alguno, pídeselo.',
          'Abajo a la derecha están tu correo, tu rol, «Mi clave» y «Salir».',
        ],
      },
      {
        id: 'mi-clave',
        titulo: 'Cambiar mi contraseña',
        pasos: [
          'Abajo a la derecha toca «🔑 Mi clave».',
          'Escribe la clave nueva dos veces (mínimo 8 caracteres). El ojito sirve para verla.',
          'Toca Guardar. Desde ese momento entras con la nueva.',
        ],
      },
      {
        id: 'recargar',
        titulo: 'Si algo no se ve o no cambia',
        puntos: [
          'Recarga la página con Ctrl + F5 (en el celular, desliza hacia abajo o cierra y abre la pestaña). Así ves la versión más reciente.',
          'Si te cambiaron permisos, recarga o sal y vuelve a entrar.',
        ],
      },
    ],
  },
  {
    id: 'cruce',
    emoji: '📊',
    titulo: 'Cruce de Inventarios',
    color: '#1565c0',
    resumen: 'Análisis de los inventarios de HioPOS: diferencias, cobros y confiabilidad por sede.',
    secciones: [
      {
        id: 'pantallas',
        titulo: 'Las pantallas del Cruce',
        intro: 'Cada pantalla se habilita por separado en los permisos del usuario.',
        puntos: [
          'Resumen: tablero general por sede y configuración de cobro.',
          'Análisis: diferencias por artículo, familia y centro de costos (Análisis de Variaciones).',
          'Cobros: faltantes cobrables y valor a cobrar.',
          'Confiabilidad: nivel de confiabilidad por inventario y almacén.',
          'Gerencial: informe gerencial y reporte en PDF.',
          'Trazabilidad: historial de un artículo entre inventarios.',
          'Ejecutivo: tablero con indicadores y tendencias.',
        ],
        ojo: ['Un usuario de sede solo ve los datos de sus propias sedes, aunque tenga estas pantallas habilitadas.'],
      },
      {
        id: 'filtros',
        titulo: 'Filtrar la información',
        pasos: [
          'Arriba elige el centro de costo: Todos, Cocina o Bar.',
          'En «Filtros avanzados» elige sede, centro de costos, subfamilia, estado y rango de fechas.',
          'Para buscar un producto, escribe el nombre o el código en «Buscar por artículo o código».',
          'Los filtros activos aparecen como etiquetas; tócalas (x) para quitarlas, o usa «Limpiar».',
        ],
      },
      {
        id: 'archivos',
        titulo: 'Archivos del Cruce: subir, ver y borrar',
        permiso: 'Subir y borrar archivos',
        pasos: [
          'En la barra de la izquierda, abajo, toca el botón ⬆ «Archivos del Cruce».',
          'Para sumar un archivo: arrastra el CSV o Excel de inventarios de HioPOS al recuadro o haz clic para elegirlo. Se suma a lo que ya está.',
          'En «Archivos cargados» ves cada archivo: cuándo y quién lo subió, fechas, inventarios, líneas y sedes.',
          'Para borrar un archivo completo, toca Borrar y confirma. Con la flechita ▸ ves sus inventarios y puedes borrar solo uno.',
        ],
        puntos: [
          'Los datos quedan en la base de datos del Cruce (no en tu computador). El archivo original no se guarda, solo sus líneas.',
          'Si subes un inventario que ya estaba, se actualiza: no se duplica.',
        ],
        ojo: ['Borrar no se puede deshacer: para recuperarlo hay que volver a subir el archivo.'],
      },
    ],
  },
  {
    id: 'inventarios',
    emoji: '📋',
    titulo: 'Inventarios',
    color: '#ef6c00',
    resumen: 'Conteo de inventarios por sede: abrir, contar, calculadora de licores, cerrar y subir al POS.',
    secciones: [
      {
        id: 'abrir',
        titulo: 'Abrir un inventario',
        permiso: 'Abrir y contar',
        pasos: [
          'En Inventarios toca «Abrir inventario».',
          'Elige la sede, el tipo (cíclico semanal o completo) y sube el archivo de stock de HioPOS (Excel o CSV con Referencia, Artículo, Stock y Coste).',
          'También se pueden abrir solos con el robot de HioPOS, o con «Abrir ahora» en los inventarios programados.',
        ],
        ojo: [
          'Revisa que el archivo sea de la sede correcta y del día: el teórico sale de ahí.',
          'Las sub-recetas con stock negativo en HioPOS saldrán con diferencias grandes al cerrar.',
        ],
      },
      {
        id: 'contar',
        titulo: 'Contar',
        permiso: 'Abrir y contar',
        pasos: [
          'En la lista toca «Contar» en el inventario abierto.',
          'Busca el producto por nombre o código y escribe la cantidad contada. Bar y Cocina cuentan cada uno lo suyo: los conteos se suman.',
          'Puedes corregir o borrar un conteo propio desde el historial del producto.',
          'El semáforo aparece apenas se cuenta cada producto: verde cuadra, amarillo/rojo tiene diferencia.',
        ],
        puntos: [
          'En la lista de inventarios ves el avance (referencias contadas) y el «Total contado» (la suma de todas las cantidades, como el total de HioPOS).',
          'Los materiales de empaque y aseo salen con la etiqueta «solo conteo» en todos los inventarios completos: se cuentan, pero no tienen semáforo ni diferencias, y a HioPOS se envía su mismo stock (no generan ajuste).',
        ],
      },
      {
        id: 'calculadora',
        titulo: 'Calculadora de licores',
        permiso: 'Abrir y contar',
        pasos: [
          'En un licor toca el ícono de la calculadora.',
          'Si el licor tiene varias presentaciones (700, 750, 1750 ml…), elige en «¿Qué botella vas a pesar?» la que tienes en la mano.',
          'Pon la báscula en ceros (TARA), pesa la botella destapada y escribe los gramos. Enter o «Agregar».',
          'Repite con cada botella abierta (puedes cambiar de presentación entre una y otra). Al final toca «Sumar al conteo».',
        ],
        puntos: ['Reglas: 1 onza = 31,25 g · 1 copa = 150 ml · cerveza/barril 1 ml = 1,01 g. Se resta el peso de la botella vacía.'],
      },
      {
        id: 'pesos',
        titulo: 'Pesos de botellas',
        permiso: 'Editar pesos de botellas',
        pasos: [
          'En Inventarios toca «Pesos de botellas».',
          'Para crear: escribe la referencia o el nombre y elige el licor de la lista (se llenan referencia, nombre y unidad). Escribe el peso de la botella vacía con su tapa y toca Crear.',
          'Para modificar: toca «Editar» en la tabla; puedes cambiar nombre, referencia, unidad o pesos y tocar «Guardar cambios».',
          'Para cargar muchos de una vez: «Subir archivo de pesos» con Referencia, Unidad de medida y Peso vacío.',
        ],
        puntos: [
          'Varias botellas pueden tener la misma referencia (ej.: Bacardí 700, 750 y 1750 ml): en la calculadora salen en el desplegable.',
          'Los licores en naranja dicen «sin ref.» o «sin unidad»: complétalos con Editar.',
        ],
      },
      {
        id: 'cerrar',
        titulo: 'Cerrar, reporte y CSV para el POS',
        pasos: [
          'Cuando todo esté contado, cierra el inventario. Queda bloqueado y pasa al Cruce.',
          '«Ver reporte» muestra confiabilidad, faltantes y sobrantes.',
          '«CSV POS» descarga el archivo para cargar el conteo en HioPOS.',
          'El robot de HioPOS puede subirlo solo («en cola del robot»). Si lo subiste a mano, toca «Ya lo subí a mano».',
        ],
        ojo: ['Eliminar un inventario borra también sus conteos y no se puede deshacer.'],
      },
      {
        id: 'calendario',
        titulo: 'Calendario y programación',
        permiso: 'Programar inventarios',
        puntos: [
          'En la pestaña Calendario ves los inventarios programados por sede (se puede descargar como foto o PDF).',
          'Quien tiene el permiso puede agendar o quitar inventarios; los atrasados aparecen arriba con «Abrir ahora».',
        ],
      },
    ],
  },
  {
    id: 'bajas',
    emoji: '🗑️',
    titulo: 'Bajas',
    color: '#c62828',
    resumen: 'Registro y análisis de bajas por sede, producto y motivo, y archivo para el POS.',
    secciones: [
      {
        id: 'registrar',
        titulo: 'Registrar una baja',
        permiso: 'Registrar bajas',
        pasos: [
          'En Bajas, pestaña «Registrar baja», elige sede, fecha y encargado (sede y encargado se recuerdan).',
          'Elige si es 🥕 Insumo o 🍽️ Producto de venta: la búsqueda solo muestra ese tipo.',
          'Busca el producto, escribe la cantidad, el motivo y una nota si hace falta. Puedes agregar varias líneas.',
          'Si quieres, toca «📷 Foto de soporte» para tomar o elegir fotos (se suben al guardar).',
          'Toca Guardar.',
        ],
        ojo: ['Si la unidad es UNIDADES y escribes 100 o más, sale un aviso: revisa que no sean gramos.'],
      },
      {
        id: 'fotos-bajas',
        titulo: 'Fotos de soporte',
        permiso: 'Registrar bajas',
        puntos: [
          'En «Detalle», cada registro tiene un botón 📷: «📷 2» si el reporte tiene 2 fotos, «📷+» si no tiene.',
          'Al tocarlo ves las fotos de todo el reporte, las amplías, agregas más o borras.',
          'Solo borra quien subió la foto o un administrador. Las fotos son privadas: las ve quien tiene acceso a esa sede.',
        ],
      },
      {
        id: 'analisis-bajas',
        titulo: 'Estadísticas y filtros',
        permiso: 'Ver estadísticas de Bajas',
        puntos: [
          'Pestañas Por sede, Productos y Motivos: valor y cantidad de bajas.',
          'Filtros: período (este mes, mes anterior, 3 meses, rango), sede, insumos/venta, motivo y estado en el ERP (pendiente / ingresada).',
          'Las tarjetas de arriba muestran registros, valor estimado, insumos vs. venta, cobros y cuántas faltan por subir al ERP.',
        ],
      },
      {
        id: 'detalle',
        titulo: 'Detalle y N° de baja',
        permiso: 'Administrar Bajas',
        pasos: [
          'En «Detalle» ves cada registro con su estado: ⏳ Pendiente ERP o ✅ con el N° de baja.',
          'Para poner el número a varios: marca las casillas (o «Seleccionar los N pendientes»), escribe el N° de baja de HioPOS y toca Asignar.',
          'Para uno solo: usa el lapicito en la columna Encargado. «Quitar N°» los devuelve a pendientes.',
          'La papelera borra un registro (pide confirmación).',
        ],
      },
      {
        id: 'csv-bajas',
        titulo: 'CSV para el POS',
        pasos: [
          'Elige una sede en los filtros (y si quieres, «Pendientes de subir al ERP»).',
          'Toca «CSV para POS». El archivo trae código;cantidad: código de barras en insumos y referencia en productos de venta.',
          'Las bajas con cantidad dudosa no se incluyen; el aviso dice cuántas quedaron fuera.',
        ],
      },
      {
        id: 'config-bajas',
        titulo: 'Configuración de Bajas',
        permiso: 'Administrar Bajas',
        puntos: [
          'Motivos: crear, renombrar, activar o desactivar.',
          'Listado de insumos y catálogo de productos de venta: se cargan con los Excel/CSV de HioPOS.',
        ],
      },
    ],
  },
  {
    id: 'calidad',
    emoji: '🛡️',
    titulo: 'Avisos de calidad',
    color: '#00796b',
    resumen: 'Reportar productos con problema de calidad (ítem, unidad, lote, fecha, motivo y foto) y cerrarlos cuando se resuelven.',
    secciones: [
      {
        id: 'nuevo-aviso',
        titulo: 'Registrar un aviso',
        permiso: 'Registrar avisos',
        pasos: [
          'Entra a «Avisos de calidad» (escudo verde en el menú) y toca «Nuevo aviso».',
          'Elige la sede y la fecha.',
          'Busca el ítem por nombre o referencia. Si no aparece, toca «usar … como ítem» para escribirlo a mano.',
          'Revisa la unidad de medida, escribe el lote (o SIN LOTE), la cantidad afectada si la sabes, y elige el motivo.',
          'En Proveedor escribe parte del nombre, el NIT o el asesor y elígelo de la lista (si no está, puedes usar el texto que escribiste). Agrega una nota si ayuda y toma al menos una foto.',
          'Toca «Guardar aviso». Queda con un número (N°) y en estado Abierto.',
        ],
        ojo: ['Los motivos son propios de Avisos de calidad (vencido, mal estado, plagas, empaque dañado…). Quien puede cerrar avisos los administra con el botón «Motivos».'],
      },
      {
        id: 'lista-avisos',
        titulo: 'Lista, filtros y Excel',
        permiso: 'Ver avisos',
        puntos: [
          'Filtra por sede, estado (abiertos o cerrados), rango de fechas o busca por ítem, lote o proveedor.',
          'El botón 📷 muestra las fotos del aviso; desde ahí también se agregan más.',
          '«Excel» descarga los avisos que estás viendo.',
          'El botón «PDF» de cada aviso descarga un documento para enviar al proveedor: datos del producto, lote, motivo, descripción, fotos y un espacio para su respuesta y firma. Si el proveedor está en el listado, incluye su NIT y contacto.',
        ],
      },
      {
        id: 'respuesta-proveedor',
        titulo: 'Respuesta del proveedor',
        permiso: 'Registrar avisos',
        pasos: [
          'En la lista, columna «Respuesta», toca «Anexar respuesta».',
          'Escribe qué respondió el proveedor (reposición, nota crédito, cambio…) y la fecha, y toca «Guardar respuesta».',
          'Con «Anexar documento o foto» sube el PDF o las fotos que envió el proveedor (por ejemplo, el aviso firmado).',
          'El aviso queda marcado «Respondió». El filtro «Sin respuesta del proveedor» muestra los que faltan.',
        ],
      },
      {
        id: 'proveedores',
        titulo: 'Listado de proveedores',
        puntos: [
          'Botón «Proveedores» arriba en Avisos de calidad: listado completo con buscador por nombre, NIT, asesor, teléfono, correo o marca.',
          'Toca un teléfono o un correo para llamar o escribir.',
          'Quien puede cerrar avisos ve «Actualizar desde Excel» para reemplazar el listado con el archivo de proveedores (mismas columnas).',
        ],
      },
      {
        id: 'cerrar-aviso',
        titulo: 'Cerrar, reabrir o eliminar',
        permiso: 'Cerrar y eliminar avisos',
        pasos: [
          'En la columna Estado toca «Cerrar», escribe cómo se resolvió (cambio del proveedor, nota crédito…) y confirma.',
          '«Reabrir» lo vuelve a Abierto. La papelera elimina el aviso con sus fotos (pide confirmación).',
        ],
      },
    ],
  },
  {
    id: 'usuarios',
    emoji: '👥',
    titulo: 'Usuarios y permisos',
    color: '#455a64',
    resumen: 'Solo administradores: crear usuarios, asignar sedes y decidir qué ve cada uno.',
    secciones: [
      {
        id: 'crear-usuario',
        titulo: 'Crear un usuario',
        permiso: 'Administrador',
        pasos: [
          'Arriba a la derecha toca «Usuarios».',
          'Escribe el correo, elige el rol y toca «Crear usuario».',
          'Copia el enlace que aparece y envíaselo: con él la persona crea su contraseña.',
        ],
        puntos: [
          'Roles: Administrador (todo), Editor, Lector (solo consulta) y Sede (solo sus sedes).',
          'Al rol Sede asígnale sus sedes y las áreas que cuenta (Bar, Cocina, Aseo, Empaque).',
        ],
      },
      {
        id: 'permisos',
        titulo: 'Qué puede ver y hacer cada uno',
        permiso: 'Administrador',
        pasos: [
          'En la fila del usuario toca «Permisos».',
          'Enciende o apaga cada opción: pantallas del Cruce, Inventarios, Bajas. Lo que cambies frente al rol queda marcado como «ajustado».',
          'El usuario debe recargar la página para ver los cambios.',
        ],
      },
      {
        id: 'claves',
        titulo: 'Claves de los usuarios',
        permiso: 'Administrador',
        puntos: [
          '«Enlace»: genera un enlace para que la persona cree o cambie su propia clave (la opción más privada).',
          '«Clave»: escribes tú una clave nueva para un usuario activo. Entrégasela por un medio privado.',
          'La papelera le quita el acceso al Cruce (la cuenta no se borra).',
        ],
      },
    ],
  },
  {
    id: 'faq',
    emoji: '❓',
    titulo: 'Preguntas frecuentes',
    color: '#6a1b9a',
    resumen: 'Problemas comunes y qué hacer.',
    secciones: [
      {
        id: 'no-veo',
        titulo: 'No me aparece un módulo o una pantalla',
        puntos: ['Recarga con Ctrl + F5. Si sigue sin aparecer, pídele al administrador que te habilite ese permiso.'],
      },
      {
        id: 'robot',
        titulo: 'El robot abrió un inventario con datos equivocados',
        puntos: [
          'No lo borres si ya tiene conteos. Pide que reemplacen su base con el archivo de stock correcto de HioPOS: los conteos se conservan.',
          'Si se borra, el robot puede volver a abrirlo con la misma base equivocada.',
        ],
      },
      {
        id: 'diferencias',
        titulo: 'Un producto sale con una diferencia enorme',
        puntos: [
          'Revisa si en HioPOS tiene stock negativo (pasa mucho con sub-recetas) o si la unidad es distinta (gramos vs. unidades).',
          'En licores, revisa que se haya elegido la botella correcta en la calculadora.',
        ],
      },
      {
        id: 'crear-cuenta',
        titulo: 'No me deja crear una cuenta en otra app',
        puntos: ['Créala primero desde Usuarios del Cruce: la base solo deja crear cuentas para correos autorizados. Después úsala en la otra app.'],
      },
    ],
  },
];
