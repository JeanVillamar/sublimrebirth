# Métodos de distribución y colocación del diseño

La prueba dispone de tres métodos:

- **Rápido:** conserva el orden de la lista y coloca las piezas por filas. Es el más predecible para revisar el pedido.
- **Ahorro de material:** procesa primero las piezas de mayor área y las encaja en las filas disponibles. Suele reducir el espacio vacío, aunque puede separar piezas del mismo jugador.
- **Ordenado por jugador:** conserva juntas, en lo posible, las piezas de cada registro del CSV y de cada unidad. Facilita separar pedidos, pero puede usar más papel.

Los tres métodos son rectangulares: calculan con los límites de cada pieza y no con el contorno real. Ninguno gira, refleja ni escala moldes en esta prueba.

## Cómo se colocará el diseño

La plantilla definitiva debe contener una plantilla limpia por talla, sin nombres ni dorsales incrustados. Cada pieza se prepara como grupo y se marcan objetos con nombres estables:

```text
PLANTILLA_M
├── FRENTE
│   ├── BASE_M
│   ├── DISEÑO_FRENTE
│   └── CAMPO_TALLA (opcional)
├── ESPALDA
│   ├── BASE_M
│   ├── DISEÑO_ESPALDA
│   ├── CAMPO_NOMBRE
│   └── CAMPO_NUMERO
└── MANGA
    ├── BASE_MANGA
    └── DISEÑO_MANGA
```

El plugin duplicará el grupo de la talla elegida, reemplazará `CAMPO_NOMBRE` y `CAMPO_NUMERO`, y aplicará el diseño dentro de una máscara de recorte o grupo de recorte de la pieza. La geometría del molde queda separada de la apariencia: cambiar el color o textura no cambia el contorno de corte.

Para mangas se debe definir si hay una manga izquierda y otra derecha, si son iguales o si una es reflejada. El reflejo no se hará automáticamente porque puede invertir textos, logos o direcciones de un patrón.

El flujo será: seleccionar modelo y talla; leer los grupos de diseño; duplicar cada diseño en su pieza; aplicar la máscara; reemplazar nombre y dorsal; validar que el diseño no salga del área protegida; y enviar el grupo terminado al método de distribución elegido.

La versión actual todavía genera contornos con textos de prueba. Para aplicar diseños reales necesito una plantilla limpia con grupos identificables para frente, espalda, manga izquierda y manga derecha, además de confirmar si las mangas deben reflejarse.
