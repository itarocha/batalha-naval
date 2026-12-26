package com.batalhanaval.domain;

import org.junit.jupiter.api.Test;

import java.util.List;

import static com.batalhanaval.TestFleets.hostFleet;
import static com.batalhanaval.TestFleets.ship;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class FleetValidatorTest {

    @Test
    void acceptsValidHorizontalAndVerticalFleetWithNames() {
        List<Ship> ships = FleetValidator.validate(hostFleet());

        assertThat(ships).hasSize(5);
        assertThat(ships).extracting(Ship::name)
                .containsExactly("Porta-aviões", "Encouraçado", "Destroier", "Submarino", "Barco de patrulha");
        assertThat(ships).extracting(Ship::length).containsExactly(5, 4, 3, 3, 2);
        assertThat(ships.stream().mapToInt(s -> s.cells().size()).sum()).isEqualTo(17);
        assertThat(ships.get(2).cells()).extracting(Coord::format).containsExactly("F1", "F2", "F3");
    }

    @Test
    void assignsLengthThreeNamesInArrivalOrder() {
        List<ShipPlacement> placements = List.of(
                ship(5, "A1", "B1", "C1", "D1", "E1"),
                ship(3, "G1", "H1", "I1"),
                ship(4, "A3", "B3", "C3", "D3"),
                ship(3, "G3", "H3", "I3"),
                ship(2, "J9", "J10")
        );

        List<Ship> ships = FleetValidator.validate(placements);

        assertThat(ships).extracting(Ship::name)
                .containsExactly("Porta-aviões", "Destroier", "Encouraçado", "Submarino", "Barco de patrulha");
        assertThat(ships.get(1).cells()).extracting(Coord::format).containsExactly("G1", "H1", "I1");
    }

    @Test
    void ordersCellsAlongHullEvenIfSentUnsorted() {
        List<Ship> ships = FleetValidator.validate(List.of(
                ship(5, "E1", "C1", "A1", "D1", "B1"),
                ship(4, "A3", "B3", "C3", "D3"),
                ship(3, "F3", "F1", "F2"),
                ship(3, "H5", "H6", "H7"),
                ship(2, "J9", "J10")
        ));

        assertThat(ships.get(0).cells()).extracting(Coord::format)
                .containsExactly("A1", "B1", "C1", "D1", "E1");
        assertThat(ships.get(2).cells()).extracting(Coord::format)
                .containsExactly("F1", "F2", "F3");
    }

    @Test
    void acceptsShipsTouchingOrthogonallyAndDiagonally() {
        List<ShipPlacement> touching = List.of(
                ship(5, "A1", "B1", "C1", "D1", "E1"),
                ship(4, "A2", "B2", "C2", "D2"),    // encostado na horizontal
                ship(3, "E2", "E3", "E4"),          // encostado na diagonal e na borda
                ship(3, "G1", "H1", "I1"),          // separado por nada? toca E1 via F1 livre; diagonal com E2
                ship(2, "J9", "J10")
        );

        List<Ship> ships = FleetValidator.validate(touching);

        assertThat(ships).hasSize(5);
        assertThat(ships.stream().flatMap(s -> s.cells().stream()).distinct().count()).isEqualTo(17);
    }

    @Test
    void rejectsDiagonalShip() {
        List<ShipPlacement> fleet = List.of(
                ship(5, "A1", "B2", "C3", "D4", "E5"),
                ship(4, "A3", "B3", "C3", "D3"),
                ship(3, "F1", "F2", "F3"),
                ship(3, "H5", "H6", "H7"),
                ship(2, "J9", "J10")
        );

        assertThatThrownBy(() -> FleetValidator.validate(fleet))
                .isInstanceOf(FleetValidationException.class)
                .hasMessageContaining("horizontal ou na vertical");
    }

    @Test
    void rejectsOverlappingShips() {
        List<ShipPlacement> fleet = List.of(
                ship(5, "A1", "B1", "C1", "D1", "E1"),
                ship(4, "A1", "A2", "A3", "A4"),
                ship(3, "F1", "F2", "F3"),
                ship(3, "H5", "H6", "H7"),
                ship(2, "J9", "J10")
        );

        assertThatThrownBy(() -> FleetValidator.validate(fleet))
                .isInstanceOf(FleetValidationException.class)
                .hasMessageContaining("mesma casa");
    }

    @Test
    void rejectsGapInsideShip() {
        List<ShipPlacement> fleet = List.of(
                ship(5, "A1", "B1", "C1", "D1", "F1"),
                ship(4, "A3", "B3", "C3", "D3"),
                ship(3, "F2", "F3", "F4"),
                ship(3, "H5", "H6", "H7"),
                ship(2, "J9", "J10")
        );

        assertThatThrownBy(() -> FleetValidator.validate(fleet))
                .isInstanceOf(FleetValidationException.class)
                .hasMessageContaining("contínuo");
    }

    @Test
    void rejectsDuplicateCellInsideSameShip() {
        List<ShipPlacement> fleet = List.of(
                ship(5, "A1", "B1", "C1", "D1", "D1"),
                ship(4, "A3", "B3", "C3", "D3"),
                ship(3, "F1", "F2", "F3"),
                ship(3, "H5", "H6", "H7"),
                ship(2, "J9", "J10")
        );

        assertThatThrownBy(() -> FleetValidator.validate(fleet))
                .isInstanceOf(FleetValidationException.class)
                .hasMessageContaining("duas vezes");
    }

    @Test
    void rejectsWrongNumberOfShips() {
        assertThatThrownBy(() -> FleetValidator.validate(List.of(ship(2, "J9", "J10"))))
                .isInstanceOf(FleetValidationException.class)
                .hasMessageContaining("exatamente 5 navios");
        assertThatThrownBy(() -> FleetValidator.validate(null))
                .isInstanceOf(FleetValidationException.class);
    }

    @Test
    void rejectsWrongLengthMultiset() {
        List<ShipPlacement> fleet = List.of(
                ship(5, "A1", "B1", "C1", "D1", "E1"),
                ship(4, "A3", "B3", "C3", "D3"),
                ship(3, "F1", "F2", "F3"),
                ship(3, "H5", "H6", "H7"),
                ship(1, "J10")
        );

        assertThatThrownBy(() -> FleetValidator.validate(fleet))
                .isInstanceOf(FleetValidationException.class)
                .hasMessageContaining("frota deve conter");
    }

    @Test
    void rejectsLengthMismatchBetweenFieldAndCells() {
        List<ShipPlacement> fleet = List.of(
                new ShipPlacement(5, List.of(Coord.parse("A1"), Coord.parse("B1"))),
                ship(4, "A3", "B3", "C3", "D3"),
                ship(3, "F1", "F2", "F3"),
                ship(3, "H5", "H6", "H7"),
                ship(2, "J9", "J10")
        );

        assertThatThrownBy(() -> FleetValidator.validate(fleet))
                .isInstanceOf(FleetValidationException.class)
                .hasMessageContaining("exatamente 5 casa");
    }

    @Test
    void rejectsNonNullCheckForNullCells() {
        List<ShipPlacement> fleet = List.of(
                new ShipPlacement(5, null),
                ship(4, "A3", "B3", "C3", "D3"),
                ship(3, "F1", "F2", "F3"),
                ship(3, "H5", "H6", "H7"),
                ship(2, "J9", "J10")
        );

        assertThatThrownBy(() -> FleetValidator.validate(fleet))
                .isInstanceOf(FleetValidationException.class);
    }
}
