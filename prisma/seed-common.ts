import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

/*
|--------------------------------------------------------------------------
| CIUDADES
|--------------------------------------------------------------------------
|
| Catálogo global de ciudades. Lo puede usar cualquier módulo.
| Actualmente se usa en las requisiciones de personal.
|
*/

const cities = [
    {
        name: "Bogotá",
    },
    {
        name: "Villavicencio",
    },
    {
        name: "Ibagué",
    },
    {
        name: "Medellín",
    },
    {
        name: "Pasto",
    },
    {
        name: "Cali",
    },
    {
        name: "Pereira",
    },
    {
        name: "Bucaramanga",
    },
    {
        name: "Cúcuta",
    },
    {
        name: "Barranquilla",
    },
    {
        name: "Cartagena",
    },
    {
        name: "Valledupar",
    },
    {
        name: "Montería",
    },
    {
        name: "Santa Marta",
    },
    {
        name: "Sincelejo",
    },
];

/*
|--------------------------------------------------------------------------
| TIPOS DE IDENTIFICACIÓN
|--------------------------------------------------------------------------
|
| Catálogo global de tipos de identificación. Lo puede usar cualquier módulo.
| Actualmente se usa en los candidatos de las requisiciones.
|
*/

const identificationTypes = [
    {
        code: "CC",
        name: "Cédula de ciudadanía",
    },
    {
        code: "CE",
        name: "Cédula de extranjería",
    },
    {
        code: "TI",
        name: "Tarjeta de identidad",
    },
    {
        code: "PA",
        name: "Pasaporte",
    },
    {
        code: "PPT",
        name: "Permiso por protección temporal",
    },
    {
        code: "OTRO",
        name: "Otro",
    },
];

const main = async () => {
    /*
    |--------------------------------------------------------------------------
    | CREAR O ACTUALIZAR CIUDADES
    |--------------------------------------------------------------------------
    |
    | El nombre de la ciudad no es único en la base de datos,
    | por eso se busca primero y solo se crea si no existe.
    |
    */

    for (const city of cities) {
        const existingCity = await prisma.city.findFirst({
            where: {
                name: city.name,
            },
        });

        if (existingCity) {
            await prisma.city.update({
                where: {
                    id: existingCity.id,
                },
                data: {
                    isActive: true,
                },
            });

            continue;
        }

        await prisma.city.create({
            data: {
                name: city.name,
                isActive: true,
            },
        });
    }

    /*
    |--------------------------------------------------------------------------
    | CREAR O ACTUALIZAR TIPOS DE IDENTIFICACIÓN
    |--------------------------------------------------------------------------
    */

    for (const identificationType of identificationTypes) {
        await prisma.identificationType.upsert({
            where: {
                code: identificationType.code,
            },
            update: {
                name: identificationType.name,
                isActive: true,
            },
            create: {
                code: identificationType.code,
                name: identificationType.name,
                isActive: true,
            },
        });
    }

    console.log(
        "Seed de catálogos globales ejecutado correctamente.",
    );
};

main()
    .catch((error) => {
        console.error(
            "Error ejecutando el seed de catálogos globales:",
            error,
        );

        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });